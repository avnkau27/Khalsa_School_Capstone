let currentUser = null;

async function loadUser() {
  try {
    const res = await fetch('/api/me');
    const data = await res.json();
    currentUser = data.user;
  } catch {
    currentUser = null;
  }

  const loginButton = document.getElementById('nav-login');
  const logoutButton = document.getElementById('nav-logout');
  const userLabel = document.getElementById('nav-user');
  const flyerLink = document.getElementById('flyer-nav-link');
  const notificationsButton = document.getElementById('nav-notifications');

  if (!currentUser) {
    loginButton?.classList.remove('hidden');
    logoutButton?.classList.add('hidden');
    userLabel?.classList.add('hidden');
    notificationsButton?.classList.add('hidden');
  } else {
    loginButton?.classList.add('hidden');
    logoutButton?.classList.remove('hidden');
    userLabel?.classList.remove('hidden');
    notificationsButton?.classList.toggle('hidden', currentUser.role !== 'Admin');
    if (userLabel) userLabel.textContent = `${currentUser.name} · ${currentUser.role}`;
  }

  if (flyerLink) {
    flyerLink.classList.toggle('hidden', !currentUser || currentUser.role !== 'Admin');
  }
}

async function logout() {
  await fetch('/auth/logout', { method: 'POST' });
  window.location.href = '/';
}

function setupNav() {
  document.getElementById('nav-notifications')?.addEventListener('click', async () => {
    window.location.href = '/notifications.html';
  });
  document.getElementById('nav-login')?.addEventListener('click', () => {
    window.location.href = '/auth/google';
  });
  document.getElementById('nav-logout')?.addEventListener('click', logout);
  loadUser();
}

//Multiple image swping carousel for events page
function setupCarousel() {
  const slides = [...document.querySelectorAll('.carousel-slide')];
  const dots = [...document.querySelectorAll('.carousel-dots button')];
  if (!slides.length) return;
  let index = 0;

  function show(nextIndex) {
    slides.forEach((slide, i) => slide.classList.toggle('active', i === nextIndex));
    dots.forEach((dot, i) => dot.classList.toggle('active', i === nextIndex));
    index = nextIndex;
  }

  dots.forEach((dot, i) => dot.addEventListener('click', () => show(i)));
  setInterval(() => show((index + 1) % slides.length), 6000);
}

setupNav();
setupCarousel();

async function loadPageFeatures() {
  const page = document.body.dataset.page;
  if (page === 'events') await setupEventsPage();
  if (page === 'event-photos') await setupEventPhotosPage();
  if (page === 'langar') setupLangarPage();
  if (page === 'flyer') setupFlyerPage();
  if(page === 'notifications') setupNotificationsPage();
}

async function setupEventsPage() {
  const grid = document.getElementById('events-grid');
  if (!grid) return;
  await loadUser();

  const createButton = document.getElementById('create-event-button');
  const dialog = document.getElementById('create-event-dialog');
  const form = document.getElementById('create-event-form');
  const feedback = document.getElementById('create-event-feedback');
  const saveButton = document.getElementById('save-event-button');
  if (currentUser?.role === 'Admin') {
    createButton.classList.remove('hidden');
    createButton.addEventListener('click', () => dialog.showModal());
  }
  document.getElementById('close-event-dialog').addEventListener('click', () => dialog.close());
  document.getElementById('cancel-event-dialog').addEventListener('click', () => dialog.close());

  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    feedback.classList.add('hidden');
    const formData = new FormData(form);
    const dateStart = new Date(formData.get('dateStart'));
    const dateEndValue = formData.get('dateEnd');
    const dateEnd = dateEndValue ? new Date(dateEndValue) : dateStart;
    if (Number.isNaN(dateStart.getTime()) || Number.isNaN(dateEnd.getTime()) || dateEnd < dateStart) {
      feedback.textContent = 'Enter a valid start date and an end date that is not before it.';
      feedback.classList.remove('hidden');
      return;
    }

    saveButton.disabled = true;
    saveButton.textContent = 'Creating...';
    try {
      const response = await fetch('/api/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventName: formData.get('eventName'),
          description: formData.get('description'),
          location: formData.get('location'),
          dateStart: dateStart.toISOString(),
          dateEnd: dateEnd.toISOString(),
          isPublished: form.elements.isPublished.checked,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not create event.');
      form.reset();
      dialog.close();
      await loadEvents();
    } catch (error) {
      feedback.textContent = error.message;
      feedback.classList.remove('hidden');
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = 'Create event';
    }
  });

  async function loadEvents() {
    try {
      const message = document.getElementById('events-feedback');
      message.classList.add('hidden');
      const response = await fetch('/api/events');
      const events = await response.json();
      if (!response.ok) throw new Error(events.error || 'Unable to load events.');
      grid.replaceChildren();
      if (!events.length) {
        const empty = document.createElement('p');
        empty.className = 'text-sm text-slate-500 col-span-full';
        empty.textContent = 'No events are available yet.';
        grid.appendChild(empty);
        return;
      }

      events.forEach((event) => {
        const link = document.createElement('a');
        link.href = `/event-photos.html?eventId=${encodeURIComponent(event.id)}`;
        link.className = 'event-card block rounded-xl border border-slate-200 bg-white shadow-sm hover:border-indigo-400 hover:shadow-md transition overflow-hidden';
        if (event.coverPhotoUrl) {
          const image = document.createElement('img');
          image.src = event.coverPhotoUrl;
          image.alt = '';
          image.className = 'event-card-image';
          link.appendChild(image);
        } else {
          const placeholder = document.createElement('div');
          placeholder.className = 'event-card-placeholder';
          placeholder.textContent = 'Community event';
          link.appendChild(placeholder);
        }
        const content = document.createElement('div');
        content.className = 'p-5';
        const title = document.createElement('h2');
        title.className = 'text-xl font-bold text-indigo-950';
        title.textContent = event.eventName;
        const date = document.createElement('p');
        date.className = 'mt-2 text-sm text-slate-600';
        date.textContent = formatEventDate(event.dateStart);
        content.append(title, date);
        if (event.location) {
          const location = document.createElement('p');
          location.className = 'mt-1 text-sm text-slate-500';
          location.textContent = event.location;
          content.appendChild(location);
        }
        if (!event.isPublished) {
          const draft = document.createElement('span');
          draft.className = 'mt-3 inline-block rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800';
          draft.textContent = 'Unpublished';
          content.appendChild(draft);
        }
        link.appendChild(content);
        grid.appendChild(link);
      });
    } catch (error) {
      grid.replaceChildren();
      const message = document.getElementById('events-feedback');
      message.textContent = error.message;
      message.classList.remove('hidden');
    }
  }

  await loadEvents();
}

function formatEventDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

async function setupEventPhotosPage() {
  await loadUser();
  const eventId = new URLSearchParams(window.location.search).get('eventId');
  const title = document.getElementById('event-title');
  const details = document.getElementById('event-details');
  const description = document.getElementById('event-description');
  const feedback = document.getElementById('upload-feedback');
  if (!eventId || !/^\d+$/.test(eventId)) {
    title.textContent = 'Event not found';
    feedback.textContent = 'Choose an event from the events page.';
    return;
  }

  try {
    const response = await fetch(`/api/events/${encodeURIComponent(eventId)}`);
    const event = await response.json();
    if (!response.ok) throw new Error(event.error || 'Event not found.');
    title.textContent = event.eventName;
    document.title = `${event.eventName} Photos | SGSS Khalsa School`;
    details.textContent = [formatEventDate(event.dateStart), event.location].filter(Boolean).join(' · ');
    if (event.description) {
      description.textContent = event.description;
      description.classList.remove('hidden');
    }
    document.getElementById('download-photos-zip').href =
      `/api/photos/zip?eventId=${encodeURIComponent(eventId)}`;
    await setupPhotoGallery(eventId);
  } catch (error) {
    title.textContent = 'Event not found';
    feedback.textContent = error.message;
  }
}

async function setupPhotoGallery(eventId) {
  const grid = document.getElementById('photo-grid');
  const carouselScene = document.getElementById('photo-carousel-scene');
  const carousel = document.getElementById('photo-carousel');
  const uploadForm = document.getElementById('upload-form');
  const uploadDialog = document.getElementById('upload-dialog');
  const uploadFeedback = document.getElementById('upload-feedback');
  const rbacFeedback = document.getElementById('rbac-feedback');
  const lightbox = document.getElementById('photo-lightbox');
  const lightboxImage = document.getElementById('lightbox-image');
  const lightboxDescription = document.getElementById('lightbox-description');
  const MAX_BATCH_BYTES = 200 * 1024 * 1024;
  let photos = [];
  let selectedPhotoIndex = -1;

  function showLightbox(index) {
    selectedPhotoIndex = index;
    const photo = photos[index];
    lightboxImage.src = photo.url;
    lightboxImage.alt = photo.title || 'Event photo';
    lightboxDescription.textContent = photo.description || 'No description provided.';
    lightboxDescription.classList.toggle('hidden', !photo.description);
    lightbox.classList.remove('hidden');
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.classList.add('lightbox-open');
  }

  function closeLightbox() {
    lightbox.classList.add('hidden');
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('lightbox-open');
    selectedPhotoIndex = -1;
  }

  function moveLightbox(direction) {
    if (photos.length) showLightbox((selectedPhotoIndex + direction + photos.length) % photos.length);
  }

  function openUploadDialog() {
    if (!uploadDialog.open) uploadDialog.showModal();
  }

  document.getElementById('open-upload-dialog').addEventListener('click', openUploadDialog);
  document.getElementById('close-upload-dialog').addEventListener('click', () => uploadDialog.close());
  document.getElementById('cancel-upload-dialog').addEventListener('click', () => uploadDialog.close());
  document.getElementById('close-lightbox').addEventListener('click', closeLightbox);
  document.getElementById('previous-photo').addEventListener('click', () => moveLightbox(-1));
  document.getElementById('next-photo').addEventListener('click', () => moveLightbox(1));
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightboxImage || event.target.closest(
      '#previous-photo, #next-photo'
    )) return;
    closeLightbox();
  });
  document.addEventListener('keydown', (event) => {
    if (lightbox.classList.contains('hidden')) return;
    if (event.key === 'Escape') closeLightbox();
    if (event.key === 'ArrowLeft') moveLightbox(-1);
    if (event.key === 'ArrowRight') moveLightbox(1);
  });

  async function loadPhotos() {
    const response = await fetch(`/api/photos?eventId=${encodeURIComponent(eventId)}`);
    photos = await response.json();
    if (!response.ok) throw new Error(photos.error || 'Unable to load photos.');
    grid.replaceChildren();
    carousel.replaceChildren();
    if (!photos.length) {
      const empty = document.createElement('p');
      empty.className = 'text-sm text-slate-500';
      empty.textContent = currentUser && ['Admin', 'Approver'].includes(currentUser.role)
        ? 'No photos are awaiting approval or approved for this event.'
        : 'No approved photos have been added to this event yet.';
      grid.appendChild(empty);
      carouselScene.classList.add('hidden');
      return;
    }

    carouselScene.classList.remove('hidden');
    const carouselCards = [];
    photos.forEach((photo, index) => {
      const carouselCard = document.createElement('article');
      carouselCard.className = 'carousel-card';
      const carouselButton = document.createElement('button');
      carouselButton.type = 'button';
      carouselButton.className = 'photo-view-button carousel-photo-button';
      carouselButton.dataset.index = index;
      const carouselImage = document.createElement('img');
      carouselImage.src = photo.url;
      carouselImage.alt = photo.title || photo.description || 'Event photo';
      carouselImage.className = 'carousel-photo-image';
      carouselImage.loading = 'lazy';
      carouselButton.appendChild(carouselImage);
      carouselCard.appendChild(carouselButton);
      carousel.appendChild(carouselCard);
      carouselCards.push(carouselCard);

      const card = document.createElement('article');
      card.className = 'photo-gallery-card';
      const imageButton = document.createElement('button');
      imageButton.type = 'button';
      imageButton.className = 'photo-view-button gallery-image-button';
      imageButton.dataset.index = index;
      const image = document.createElement('img');
      image.src = photo.url;
      image.alt = photo.title || photo.description || 'Event photo';
      image.className = 'gallery-image';
      image.loading = 'lazy';
      imageButton.appendChild(image);
      const cardDetails = document.createElement('div');
      cardDetails.className = 'gallery-card-details';
      const photoTitle = document.createElement('span');
      photoTitle.className = 'text-sm font-semibold truncate text-white';
      photoTitle.textContent = photo.title || photo.guestName || 'Event photo';
      cardDetails.appendChild(photoTitle);
      if (photo.status === 'Pending') {
        const status = document.createElement('span');
        status.className = 'text-xs font-semibold text-amber-700';
        status.textContent = 'Pending approval';
        cardDetails.appendChild(status);
      }
      if (['Admin', 'Approver'].includes(currentUser?.role) && photo.status === 'Pending') {
        const approve = document.createElement('button');
        approve.dataset.id = photo.id;
        approve.className = 'approve-photo-btn px-2.5 py-1 bg-emerald-600 text-white text-xs font-medium rounded-lg';
        approve.textContent = 'Approve';
        cardDetails.appendChild(approve);
      }
      if (currentUser?.role === 'Admin') {
        const remove = document.createElement('button');
        remove.dataset.id = photo.id;
        remove.className = 'delete-photo-btn px-2.5 py-1 bg-red-600 text-white text-xs font-medium rounded-lg';
        remove.textContent = 'Delete';
        cardDetails.appendChild(remove);
      }
      card.append(imageButton, cardDetails);
      grid.appendChild(card);
    });
    const cardWidth = carouselCards[0].getBoundingClientRect().width;
    const radius = photos.length > 1
      ? (cardWidth + 36) / (2 * Math.sin(Math.PI / photos.length))
      : 0;
    carouselCards.forEach((card, index) => {
      card.style.transform = `rotateY(${index * 360 / photos.length}deg) translateZ(-${radius}px)`;
    });
  }

  carousel.addEventListener('click', (event) => {
    const imageButton = event.target.closest('.photo-view-button');
    if (imageButton) showLightbox(Number(imageButton.dataset.index));
  });

  grid.addEventListener('click', async (event) => {
    const imageButton = event.target.closest('.photo-view-button');
    if (imageButton) {
      showLightbox(Number(imageButton.dataset.index));
      return;
    }
    const button = event.target.closest('.delete-photo-btn, .approve-photo-btn');
    if (!button) return;
    const isApproval = button.classList.contains('approve-photo-btn');
    const response = await fetch(
      `/api/photos/${button.dataset.id}${isApproval ? '/approve' : ''}`,
      { method: isApproval ? 'POST' : 'DELETE' }
    );
    const result = await response.json();
    rbacFeedback.classList.remove('hidden');
    rbacFeedback.textContent = response.ok
      ? result.message
      : `${response.status}: ${result.error || 'Request failed'}`;
    if (response.ok) await loadPhotos();
  });

  async function submitPhotoUpload(event, form) {
    event.preventDefault();
    const fileInput = form.querySelector('input[type="file"]');
    const guestName = form.querySelector('[name="guestName"]');
    const description = form.querySelector('[name="description"]');
    const button = form.querySelector('button[type="submit"]');
    const files = [...fileInput.files];
    if (!files.length) return;
    if (files.length > 200) {
      uploadFeedback.textContent = 'You can upload up to 200 photos per batch.';
      return;
    }

    button.disabled = true;
    button.textContent = 'Compressing & Uploading...';
    try {
      const formData = new FormData();
      formData.append('guestName', guestName.value);
      formData.append('description', description.value);
      formData.append('eventId', eventId);
      let totalBytes = 0;
      for (const file of files) {
        const compressed = await window.imageCompression(file, {
          maxSizeMB: 1,
          maxWidthOrHeight: 1280,
          useWebWorker: true,
        });
        totalBytes += compressed.size;
        if (totalBytes > MAX_BATCH_BYTES) {
          throw new Error('The selected photos exceed the 200 MB batch limit after compression.');
        }
        formData.append('images', compressed, compressed.name);
      }
      const response = await fetch('/api/photos', { method: 'POST', body: formData });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Upload failed');
      uploadFeedback.textContent = `${result.photos.length} photo${result.photos.length === 1 ? '' : 's'} uploaded and awaiting approval.`;
      form.reset();
      if (uploadDialog.open) uploadDialog.close();
      await loadPhotos();
    } catch (error) {
      uploadFeedback.textContent = `Error: ${error.message}`;
    } finally {
      button.disabled = false;
      button.textContent = form === uploadForm ? 'Compress & Upload' : 'Upload photos';
    }
  }

  uploadForm.addEventListener('submit', (event) => submitPhotoUpload(event, uploadForm));

  try {
    await loadPhotos();
  } catch (error) {
    uploadFeedback.textContent = error.message;
  }
}


function setupLangarPage() {
  const STORAGE_KEY = 'sgss_langar_bookings_v1';
  let selectedDateKey = null;
  let toastTimeout = null;

  function loadBookings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (err) {
      console.error('Failed to read Langar bookings:', err);
      return {};
    }
  }

  function saveBookings(bookings) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
    } catch (err) {
      console.error('Failed to save Langar bookings:', err);
    }
  }

  function isSundayApproved(entry) {
    if (!entry) return false;
    if (entry.status === 'approved') return true;
    return Array.isArray(entry.requests) && entry.requests.some((req) => req.status === 'approved');
  }

  function hasInProgressRequest(entry) {
    if (!entry) return false;
    if (entry.status === 'in_progress') return true;
    return Array.isArray(entry.requests) && entry.requests.some((req) => req.status === 'in_progress');
  }

  import('/vendor/date-fns/nextSunday.js').then(async ({ nextSunday }) => {
    const [{ addWeeks }, { format }] = await Promise.all([
      import('/vendor/date-fns/addWeeks.js'),
      import('/vendor/date-fns/format.js'),
    ]);

    const list = document.getElementById('sundays-list');
    const modal = document.getElementById('langar-modal');
    const modalDate = document.getElementById('langar-modal-date');
    const closeBtn = document.getElementById('langar-modal-close');
    const cancelBtn = document.getElementById('langar-modal-cancel');
    const form = document.getElementById('langar-booking-form');

    if (!list || !modal || !form) return;

    const firstSunday = nextSunday(new Date());

    function openModal(dateKey, formattedDate) {
      selectedDateKey = dateKey;
      if (modalDate) modalDate.textContent = formattedDate;
      form.reset();
      modal.classList.remove('hidden');
      modal.classList.add('flex');
      document.getElementById('seva-name')?.focus();
    }

    function closeModal() {
      selectedDateKey = null;
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    }

    function renderSchedule() {
      const bookings = loadBookings();
      list.innerHTML = '';

      let visibleCount = 0;

      for (let i = 0; i < 8; i++) {
        const sunday = addWeeks(firstSunday, i);
        const dateKey = format(sunday, 'yyyy-MM-dd');
        const formattedDate = format(sunday, 'EEEE, MMMM d, yyyy');
        const entry = bookings[dateKey];

        // Remove approved dates from the schedule
        if (isSundayApproved(entry)) {
          continue;
        }

        visibleCount += 1;
        const isInProgress = hasInProgressRequest(entry);

        const row = document.createElement('li');
        row.className = 'flex items-center gap-3';

        const box = document.createElement('div');
        box.className = isInProgress
          ? 'flex-1 flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-amber-50/80 border border-amber-200 transition'
          : 'flex-1 flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200 transition';

        const leftInfo = document.createElement('div');
        leftInfo.className = 'flex flex-wrap items-center gap-3';

        const dateSpan = document.createElement('span');
        dateSpan.className = isInProgress
          ? 'font-semibold text-amber-950'
          : 'font-semibold text-emerald-950';
        dateSpan.textContent = formattedDate;

        const badge = document.createElement('span');
        badge.className = isInProgress
          ? 'text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-200 text-amber-900'
          : 'text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-600 text-white';
        badge.textContent = isInProgress ? 'In progress' : 'Available';

        leftInfo.append(dateSpan, badge);
        box.appendChild(leftInfo);

        const bookBtn = document.createElement('button');
        bookBtn.type = 'button';
        bookBtn.className =
          'shrink-0 px-4 py-2 rounded-xl bg-indigo-900 hover:bg-indigo-800 text-white text-sm font-semibold shadow-2xs transition';
        bookBtn.textContent = 'Book';
        bookBtn.addEventListener('click', () => openModal(dateKey, formattedDate));

        row.append(box, bookBtn);
        list.appendChild(row);
      }

      if (visibleCount === 0) {
        const empty = document.createElement('li');
        empty.className = 'p-6 rounded-xl bg-slate-50 border border-slate-200 text-center text-sm text-slate-500';
        empty.textContent = 'All upcoming Sundays in this window have been booked and approved.';
        list.appendChild(empty);
      }
    }

    closeBtn?.addEventListener('click', closeModal);
    cancelBtn?.addEventListener('click', closeModal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
        closeModal();
      }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!selectedDateKey) return;

      const formData = new FormData(form);
      const name = String(formData.get('name') || '').trim();
      const phone = String(formData.get('phone') || '').trim();
      const email = String(formData.get('email') || '').trim();

      if (!name || !phone || !email) return;

      const bookings = loadBookings();
      const existing = bookings[selectedDateKey];
      const existingRequests = Array.isArray(existing?.requests)
        ? existing.requests
        : existing?.name
          ? [{
              status: existing.status || 'in_progress',
              name: existing.name,
              phone: existing.phone,
              email: existing.email,
              submittedAt: existing.submittedAt || new Date().toISOString(),
            }]
          : [];

      existingRequests.push({
        status: 'in_progress',
        name,
        phone,
        email,
        submittedAt: new Date().toISOString(),
      });

      bookings[selectedDateKey] = {
        status: 'in_progress',
        requests: existingRequests,
      };
      saveBookings(bookings);

      closeModal();
      renderSchedule();
      showNotification('Your Langar Seva booking has been sent to administration to review!');
    });

    renderSchedule();
  }).catch((error) => console.error('Langar schedule error:', error));
}

async function setupFlyerPage() {
  await loadUser();
  if (!currentUser || currentUser.role !== 'Admin') {
    window.location.href = '/';
    return;
  }

  document.getElementById('flyer-form')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const flyerDetails = {
      eventName: document.getElementById('flyer-event-name').value.trim(),
      eventDate: document.getElementById('flyer-event-date').value,
      startTime: document.getElementById('flyer-start-time').value,
      endTime: document.getElementById('flyer-end-time').value,
      location: document.getElementById('flyer-location').value.trim(),
      additionalDetails: document.getElementById('flyer-additional-details').value.trim(),
    };
    const preview = document.getElementById('flyer-preview');
    const button = document.getElementById('generate-flyer-btn');
    button.disabled = true;
    button.textContent = 'Generating...';
    preview.innerHTML = '<p class="text-sm text-slate-600">Calling Gemini...</p>';

    try {
      const res = await fetch('/api/flyer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(flyerDetails),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate flyer');
      preview.innerHTML = data.html.replace(/```html|```/gi, '').trim();
    } catch (error) {
      preview.innerHTML = `<p class="text-sm text-red-600">Error: ${error.message}</p>`;
    } finally {
      button.disabled = false;
      button.textContent = 'Generate AI Flyer';
    }
  });

  document.getElementById('download-flyer-btn')?.addEventListener('click', async () => {
    const node = document.getElementById('flyer-preview');
    const dataUrl = await window.htmlToImage.toPng(node);
    const link = document.createElement('a');
    link.download = 'khalsa-school-flyer.png';
    link.href = dataUrl;
    link.click();
  });
}

async function setupNotificationsPage() {
  await loadUser();
  if (!currentUser || currentUser.role !== 'Admin') {
    window.location.href = '/';
    return;
  }

  const sortSelect = document.getElementById('notification-sort');
  const feedback = document.getElementById('notifications-feedback');
  const notificationLists = {
    uploadBatchId: {
      element: document.getElementById('photo-uploads-notifications'),
      emptyMessage: 'No recent photo upload notifications.',
      label: (id) => `Photo upload batch #${id}`,
    },
    langarBookingId: {
      element: document.getElementById('langar-seva-notifications'),
      emptyMessage: 'No recent Langar Seva notifications.',
      label: (id) => `Langar booking #${id}`,
    },
    flyerId: {
      element: document.getElementById('flyer-uploads-notifications'),
      emptyMessage: 'No recent flyer notifications.',
      label: (id) => `Flyer #${id}`,
    },
  };

  if (!sortSelect || !feedback || Object.values(notificationLists).some(({ element }) => !element)) {
    throw new Error('The notifications page is missing required list or sorting elements.');
  }

  let notifications;
  try {
    const response = await fetch('/api/notifications');
    if (!response.ok) {
      throw new Error(`Unable to load notifications (HTTP ${response.status}).`);
    }

    notifications = await response.json();
    if (!Array.isArray(notifications)) {
      throw new Error('The notifications API returned an invalid response.');
    }
  } catch (error) {
    console.error('Unable to load notifications:', error);
    feedback.textContent = 'Unable to load notifications. Please refresh the page to try again.';
    feedback.classList.remove('hidden');
    return;
  }

  function renderNotifications() {
    const groups = {
      uploadBatchId: [],
      langarBookingId: [],
      flyerId: [],
    };

    notifications.forEach((notification) => {
      const target = Object.keys(groups).find((key) => notification[key] != null);
      if (!target) {
        console.warn('Skipping notification without a recognized target:', notification.id);
        return;
      }
      groups[target].push(notification);
    });

    const direction = sortSelect.value === 'oldest' ? 1 : -1;
    Object.entries(groups).forEach(([target, items]) => {
      const { element, emptyMessage, label } = notificationLists[target];
      items.sort((a, b) => {
        const timeA = new Date(a.createdAt).getTime();
        const timeB = new Date(b.createdAt).getTime();
        return direction * (timeA - timeB);
      });

      element.replaceChildren();
      if (!items.length) {
        const emptyItem = document.createElement('li');
        emptyItem.className = 'text-sm text-slate-400 italic';
        emptyItem.textContent = emptyMessage;
        element.appendChild(emptyItem);
        return;
      }

      items.forEach((notification) => {
        const item = document.createElement('li');
        item.className = 'rounded-lg bg-slate-50 p-3';

        const title = document.createElement('p');
        title.className = 'text-sm font-medium text-slate-800';
        title.textContent = label(notification[target]);

        const status = document.createElement('p');
        status.className = 'mt-1 text-xs text-slate-500';
        status.textContent = notification.isRead ? 'Read' : 'Unread';

        const timestamp = document.createElement('time');
        timestamp.className = 'mt-1 block text-xs text-slate-500';
        const date = new Date(notification.createdAt);
        timestamp.textContent = Number.isNaN(date.getTime())
          ? 'Date unavailable'
          : date.toLocaleString();
        if (!Number.isNaN(date.getTime())) {
          timestamp.dateTime = date.toISOString();
        }

        item.append(title, status, timestamp);
        element.appendChild(item);
      });
    });
  }

  sortSelect.addEventListener('change', renderNotifications);
  renderNotifications();
}

loadPageFeatures();
