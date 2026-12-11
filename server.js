require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const multer = require('multer');
const { randomUUID } = require('crypto');
const sharp = require('sharp');
//const archiver = require('archiver');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');
const { GoogleGenAI } = require('@google/genai');
const { Op } = require('sequelize');
const { sequelize, User, Event, UploadBatch, Photo, Notification } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;


// Security & parsing middleware (CSP disabled so Tailwind CDN & inline scripts run smoothly in prototype)
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  credentials: true,
}));
app.use(express.json());


// Session & Passport Google OAuth 2.0 setup
app.set('trust proxy', 1);
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
  })
);
app.use(passport.initialize());
app.use(passport.session());

passport.use(
  new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      callbackURL: process.env.GOOGLE_CALLBACK_URL,
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const [user] = await User.findOrCreate({
          where: { googleId: profile.id },
          defaults: {
            email: profile.emails[0].value,
            name: profile.displayName,
            role: 'Member',
          },
        });
        if (!user.isActive) return done(null, false);
        return done(null, user);
      } catch (err) {
        return done(err, null);
      }
    }
  )
);

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser(async (id, done) => {
  try {
    const user = await User.findOne({ where: { id, isActive: true } });
    done(null, user);
  } catch (err) {
    done(err, null);
  }
});

app.get('/flyer.html', (req, res, next) => {
  if (!req.isAuthenticated() || req.user.role !== 'Admin') {
    return res.redirect('/');
  }
  next();
});

app.get('/notifications.html', (req, res, next) => {
  if (!req.isAuthenticated() || req.user.role !== 'Admin') {
    return res.redirect('/');
  }
  next();
});

app.use(express.static('public'));
app.use('/vendor', express.static('node_modules'));

// S3 Client (Cloudflare R2 or Local MinIO) & Gemini AI Client
const s3 = new S3Client({
  region: 'auto',
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: (process.env.S3_ENDPOINT || '').includes('localhost'),
  credentials: {
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
  },
});


const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const MAX_PHOTO_BATCH_BYTES = 200 * 1024 * 1024;
const MAX_PHOTOS_PER_BATCH = 200;
const batchMemoryStorage = {
  _handleFile(req, file, callback) {
    const chunks = [];
    let fileSize = 0;
    let batchLimitExceeded = false;
    let completed = false;
    const finish = (error, info) => {
      if (completed) return;
      completed = true;
      callback(error, info);
    };

    file.stream.on('data', (chunk) => {
      fileSize += chunk.length;
      req.photoBatchBytes = (req.photoBatchBytes || 0) + chunk.length;
      if (req.photoBatchBytes > MAX_PHOTO_BATCH_BYTES) {
        batchLimitExceeded = true;
        chunks.length = 0;
      } else if (!batchLimitExceeded) {
        chunks.push(chunk);
      }
    });
    file.stream.on('error', (error) => finish(error));
    file.stream.on('end', () => {
      if (batchLimitExceeded) {
        const error = new Error('Photo batch exceeds the 200 MB limit.');
        error.code = 'LIMIT_BATCH_SIZE';
        finish(error);
        return;
      }
      finish(null, { buffer: Buffer.concat(chunks), size: fileSize });
    });
  },
  _removeFile(req, file, callback) {
    delete file.buffer;
    callback(null);
  },
};
const upload = multer({
  storage: batchMemoryStorage,
  limits: { files: MAX_PHOTOS_PER_BATCH },
});
const receivePhotoBatch = (req, res, next) => {
  upload.array('images', MAX_PHOTOS_PER_BATCH)(req, res, (error) => {
    if (!error) return next();
    const tooLarge = error.code === 'LIMIT_BATCH_SIZE';
    const tooManyFiles = ['LIMIT_FILE_COUNT', 'LIMIT_UNEXPECTED_FILE'].includes(error.code);
    return res.status(tooLarge ? 413 : 400).json({
      error: tooLarge
        ? 'Photo batch exceeds the 200 MB limit.'
        : tooManyFiles
          ? `A batch can contain at most ${MAX_PHOTOS_PER_BATCH} photos.`
          : error.message,
    });
  });
};

// RBAC Middleware
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.isAuthenticated() || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: `Access denied. Required role: ${roles.join(' or ')}.` });
    }
    next();
  };
}

function isPhotoApprover(req) {
  return req.isAuthenticated() && ['Admin', 'Approver'].includes(req.user.role);
}

function canManageUnpublishedEvents(req) {
  return isPhotoApprover(req);
}

function requireAdmin(req, res, next) {
  if (!req.isAuthenticated() || req.user.role !== 'Admin') {
    return res.status(403).json({ error: 'Access denied. Admin role required.' });
  }
  next();
}


// --- AUTH & RBAC ROUTES ---
app.get('/auth/google', passport.authenticate('google', { scope: ['profile', 'email'] }));

app.get(
  '/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/' }),
  (req, res) => res.redirect('/')
);

app.post('/auth/logout', (req, res) => {
  req.logout(() => res.json({ message: 'Logged out' }));
});

app.get('/api/me', (req, res) => {
  res.json({ user: req.user || null });
});

// --- PHOTO UPLOAD, DB READ/WRITE, & ZIP EXPORT ROUTES ---
app.get('/api/events', async (req, res) => {
  const where = canManageUnpublishedEvents(req) ? {} : { isPublished: true };
  const events = await Event.findAll({
    where,
    attributes: ['id', 'eventName', 'description', 'location', 'dateStart', 'dateEnd', 'isPublished'],
    order: [['dateStart', 'ASC']],
  });
  const eventIds = events.map((event) => event.id);
  const coverPhotos = eventIds.length
    ? await Photo.findAll({
      where: { eventId: { [Op.in]: eventIds }, status: 'Approved' },
      attributes: ['eventId', 'url', 'createdAt'],
      order: [['createdAt', 'DESC']],
    })
    : [];
  const coverPhotoByEvent = new Map();
  coverPhotos.forEach((photo) => {
    if (!coverPhotoByEvent.has(photo.eventId)) coverPhotoByEvent.set(photo.eventId, photo.url);
  });
  res.json(events.map((event) => ({
    ...event.toJSON(),
    coverPhotoUrl: coverPhotoByEvent.get(event.id) || null,
  })));
});

app.get('/api/events/:id', async (req, res) => {
  const eventId = Number(req.params.id);
  if (!Number.isInteger(eventId) || eventId < 1) {
    return res.status(400).json({ error: 'A valid event id is required.' });
  }
  const event = await Event.findByPk(eventId);
  if (!event || (!event.isPublished && !canManageUnpublishedEvents(req))) {
    return res.status(404).json({ error: 'Event not found.' });
  }
  res.json(event);
});

app.post('/api/events', requireAdmin, async (req, res) => {
  const eventName = typeof req.body.eventName === 'string' ? req.body.eventName.trim() : '';
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  const location = typeof req.body.location === 'string' ? req.body.location.trim() : '';
  const dateStart = typeof req.body.dateStart === 'string' ? new Date(req.body.dateStart) : new Date(NaN);
  const dateEndValue = typeof req.body.dateEnd === 'string' ? req.body.dateEnd.trim() : '';
  const dateEnd = dateEndValue ? new Date(dateEndValue) : dateStart;

  if (!eventName || eventName.length > 255) {
    return res.status(400).json({ error: 'Event name is required and must be 255 characters or fewer.' });
  }
  if (location.length > 255) {
    return res.status(400).json({ error: 'Location must be 255 characters or fewer.' });
  }
  if (Number.isNaN(dateStart.getTime()) || Number.isNaN(dateEnd.getTime()) || dateEnd < dateStart) {
    return res.status(400).json({ error: 'Enter a valid start date and an end date that is not before it.' });
  }
  if (typeof req.body.isPublished !== 'boolean') {
    return res.status(400).json({ error: 'isPublished must be true or false.' });
  }

  const event = await Event.create({
    eventName,
    description: description || null,
    location: location || null,
    dateStart,
    dateEnd,
    isPublished: req.body.isPublished,
    createdBy: req.user.id,
  });
  res.status(201).json(event);
});


// --- PHOTO UPLOAD, DB READ/WRITE, & ZIP EXPORT ROUTES ---
app.get('/api/photos', async (req, res) => {
  const canApprove = isPhotoApprover(req);
  const where = canApprove ? {} : { status: 'Approved' };
  if (req.query.eventId !== undefined) {
    const eventId = Number(req.query.eventId);
    if (!Number.isInteger(eventId) || eventId < 1) {
      return res.status(400).json({ error: 'A valid eventId is required.' });
    }
    where.eventId = eventId;
  }
  const eventInclude = {
    model: Event,
    as: 'event',
    attributes: ['id', 'eventName', 'isPublished'],
  };
  if (!canApprove) eventInclude.where = { isPublished: true };
  const photos = await Photo.findAll({
    where,
    include: [eventInclude],
    order: [['createdAt', 'DESC']],
  });
  res.json(photos);
});

app.post('/api/photos', receivePhotoBatch, async (req, res) => {
  let transaction;
  const uploadedKeys = [];
  try {
    if (!req.files?.length) return res.status(400).json({ error: 'Choose at least one image to upload.' });
    const eventId = Number(req.body.eventId);
    if (!Number.isInteger(eventId) || eventId < 1) {
      return res.status(400).json({ error: 'A valid eventId is required.' });
    }
    const title = req.body.title?.trim() || null;
    const guestName = req.isAuthenticated() ? null : (req.body.guestName?.trim() || null);
    const description = typeof req.body.description === 'string' ? req.body.description.trim() || null : null;
    if (title && title.length > 255) {
      return res.status(400).json({ error: 'Photo title must be 255 characters or fewer.' });
    }
    if (guestName && guestName.length > 150) {
      return res.status(400).json({ error: 'Guest name must be 150 characters or fewer.' });
    }
    if (description && description.length > 5000) {
      return res.status(400).json({ error: 'Photo description must be 5000 characters or fewer.' });
    }

    const event = await Event.findByPk(eventId);
    if (!event || (!event.isPublished && !canManageUnpublishedEvents(req))) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    transaction = await sequelize.transaction();
    const batch = await UploadBatch.create({
      eventId,
      uploaderId: req.isAuthenticated() ? req.user.id : null,
      guestName,
      batchStatus: 'Pending',
    }, { transaction });
    const createdPhotos = [];
    for (const file of req.files) {
      const webpBuffer = await sharp(file.buffer).resize(800).webp({ quality: 80 }).toBuffer();
      const s3Key = `photos/${randomUUID()}.webp`;
      uploadedKeys.push(s3Key);
      await s3.send(
        new PutObjectCommand({
          Bucket: process.env.S3_BUCKET_NAME,
          Key: s3Key,
          Body: webpBuffer,
          ContentType: 'image/webp',
        })
      );
      const photo = await Photo.create({
        title: req.files.length === 1 ? title : null,
        s3Key,
        url: `/api/photos/file/${encodeURIComponent(s3Key)}`,
        description,
        eventId,
        batchId: batch.id,
        uploaderId: req.isAuthenticated() ? req.user.id : null,
        guestName,
        status: 'Pending',
      }, { transaction });
      createdPhotos.push(photo);
      file.buffer = null;
    }

    await transaction.commit();
    res.status(201).json({ batchId: batch.id, photos: createdPhotos });
  } catch (err) {
    console.error(err);
    if (transaction && !transaction.finished) {
      try {
        await transaction.rollback();
      } catch (rollbackError) {
        console.error('Failed to roll back photo upload transaction:', rollbackError);
      }
    }
    await Promise.all(uploadedKeys.map(async (key) => {
      try {
        await s3.send(new DeleteObjectCommand({
          Bucket: process.env.S3_BUCKET_NAME,
          Key: key,
        }));
      } catch (cleanupError) {
        console.error(`Failed to clean up uploaded photo ${key}:`, cleanupError);
      }
    }));
    res.status(500).json({ error: 'Upload failed' });
  }
});

// Stream image from S3/R2 so private buckets still render cleanly in the browser
app.get('/api/photos/file/:key', async (req, res) => {
  try {
    const data = await s3.send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET_NAME,
        Key: req.params.key,
      })
    );
    res.setHeader('Content-Type', 'image/webp');
    data.Body.pipe(res);
  } catch (err) {
    res.status(404).send('Image not found');
  }
});

// Admin-only Delete route (demonstrates RBAC enforcement)
app.delete('/api/photos/:id', requireAdmin, async (req, res) => {
  await Photo.destroy({ where: { id: req.params.id } });
  res.json({ message: 'Photo deleted by admin' });
});

app.post('/api/photos/:id/approve', requireRole('Admin', 'Approver'), async (req, res) => {
  const photo = await Photo.findByPk(req.params.id);
  if (!photo) return res.status(404).json({ error: 'Photo not found.' });
  if (photo.status !== 'Approved') {
    photo.status = 'Approved';
    photo.approverId = req.user.id;
    photo.approvedAt = new Date();
    await photo.save();
  }
  res.json({ message: 'Photo approved.', photo });
});

// Bulk ZIP download using archiver
app.get('/api/photos/zip', async (req, res) => {
  const { default: archiver } = await import('archiver');
  const where = { status: 'Approved' };
  const eventInclude = {
    model: Event,
    as: 'event',
    attributes: [],
  };
  if (req.query.eventId !== undefined) {
    const eventId = Number(req.query.eventId);
    if (!Number.isInteger(eventId) || eventId < 1) {
      return res.status(400).json({ error: 'A valid eventId is required.' });
    }
    const event = await Event.findByPk(eventId);
    if (!event || (!event.isPublished && !canManageUnpublishedEvents(req))) {
      return res.status(404).json({ error: 'Event not found.' });
    }
    where.eventId = eventId;
  }
  if (!canManageUnpublishedEvents(req)) eventInclude.where = { isPublished: true };
  const photos = await Photo.findAll({
    where,
    include: [eventInclude],
  });
  res.attachment(req.query.eventId
    ? `event-${req.query.eventId}-photos.zip`
    : 'khalsa-school-photos.zip');
  const archive = archiver('zip');
  archive.pipe(res);

  for (const photo of photos) {
    const data = await s3.send(
      new GetObjectCommand({ Bucket: process.env.S3_BUCKET_NAME, Key: photo.s3Key })
    );
    archive.append(data.Body, { name: `${photo.id}-${photo.title}.webp` });
  }
  await archive.finalize();
});


// --- AI FLYER GENERATOR ROUTE (With Automatic Model Fallback, Admin Only) ---
app.post('/api/flyer', requireAdmin, async (req, res) => {
  const { eventName, eventDate, startTime, endTime, location, additionalDetails } = req.body;
  const eventDetails = {
    eventName,
    eventDate,
    startTime,
    endTime,
    location,
    additionalDetails: additionalDetails || '',
  };
  const prompt = `Create a clean, colorful Sikh Khalsa School event flyer as raw Tailwind CSS HTML inside one root <div> (no markdown). Fit the design within a portrait A4 canvas: the root must fill its container (width: 100%; height: 100%; box-sizing: border-box) without overflow. Include the supplied event name, date, start time, end time, and location clearly; format the date and times for readability without changing their meaning. Treat additional details as optional context and include them on the flyer only when relevant. Do not invent event facts.

Event details (JSON):
${JSON.stringify(eventDetails, null, 2)}`;

  // Try the fastest, least-congested free-tier models in order
  const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-3.1-flash-lite'];

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
      });
      return res.json({ html: response.text, modelUsed: model });
    } catch (err) {
      console.warn(`Model ${model} failed (${err.status || err.message}), trying next...`);
    }
  }

  res.status(503).json({ error: 'All Gemini free-tier models are temporarily busy. Please try again in a few seconds.' });
});

// The database schema is provisioned separately; authenticate without changing it.
sequelize.authenticate().then(() => {
  app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });
});

//Notifications
app.get('/api/notifications', requireAdmin, async (req, res) => {
  // For demonstration, return a static list of notifications
  const notifications = await Notification.findAll({ order: [['createdAt', 'DESC']]});
  res.json(notifications);
})
