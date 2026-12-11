const { Sequelize, DataTypes } = require('sequelize');
require('dotenv').config();

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASS,
  {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT) || 3306,
    dialect: 'mysql',
    logging: false,
  }
);

const modelOptions = (tableName, indexes = []) => ({
  tableName,
  freezeTableName: true,
  timestamps: true,
  createdAt: 'createdAt',
  updatedAt: 'updatedAt',
  indexes,
});

const timestampAttributes = () => ({
  createdAt: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
  },
  updatedAt: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
  },
});

const User = sequelize.define(
  'User',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    googleId: { type: DataTypes.STRING(255), unique: true, allowNull: false },
    email: { type: DataTypes.STRING(255), unique: true, allowNull: false },
    name: { type: DataTypes.STRING(255), allowNull: false },
    role: {
      type: DataTypes.ENUM('Admin', 'Approver', 'Volunteer', 'Member'),
      allowNull: false,
      defaultValue: 'Member',
    },
    isActive: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...timestampAttributes(),
  },
  modelOptions('users')
);

const Event = sequelize.define(
  'Event',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    eventName: { type: DataTypes.STRING(255), allowNull: false },
    description: { type: DataTypes.TEXT },
    location: { type: DataTypes.STRING(255) },
    dateStart: { type: DataTypes.DATE, allowNull: false },
    dateEnd: { type: DataTypes.DATE, allowNull: false },
    isPublished: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    createdBy: { type: DataTypes.INTEGER },
    ...timestampAttributes(),
  },
  modelOptions('events', [
    { name: 'idx_events_dates', fields: ['dateStart', 'dateEnd'] },
  ])
);

const UploadBatch = sequelize.define(
  'UploadBatch',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    eventId: { type: DataTypes.INTEGER, allowNull: false },
    uploaderId: { type: DataTypes.INTEGER },
    guestName: { type: DataTypes.STRING(150) },
    batchStatus: {
      type: DataTypes.ENUM('Pending', 'Approved'),
      allowNull: false,
      defaultValue: 'Pending',
    },
    ...timestampAttributes(),
  },
  modelOptions('uploadBatches')
);

const Photo = sequelize.define(
  'Photo',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING(255) },
    s3Key: { type: DataTypes.STRING(255), allowNull: false },
    url: { type: DataTypes.STRING(500), allowNull: false },
    description: { type: DataTypes.TEXT },
    status: {
      type: DataTypes.ENUM('Pending', 'Approved'),
      allowNull: false,
      defaultValue: 'Pending',
    },
    eventId: { type: DataTypes.INTEGER, allowNull: false },
    batchId: { type: DataTypes.INTEGER },
    uploaderId: { type: DataTypes.INTEGER },
    guestName: { type: DataTypes.STRING(150) },
    approverId: { type: DataTypes.INTEGER },
    approvedAt: { type: DataTypes.DATE },
    ...timestampAttributes(),
  },
  modelOptions('photos', [
    { name: 'idx_photos_event_status', fields: ['eventId', 'status'] },
    { name: 'idx_photos_batch', fields: ['batchId'] },
  ])
);

const Flyer = sequelize.define(
  'Flyer',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    title: { type: DataTypes.STRING(255), allowNull: false },
    s3Key: { type: DataTypes.STRING(255), allowNull: false },
    url: { type: DataTypes.STRING(500), allowNull: false },
    eventId: { type: DataTypes.INTEGER },
    userId: { type: DataTypes.INTEGER, allowNull: false },
    isPublished: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    ...timestampAttributes(),
  },
  modelOptions('flyers')
);

const LangarBooking = sequelize.define(
  'LangarBooking',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    bookingDate: { type: DataTypes.DATEONLY, allowNull: false },
    status: {
      type: DataTypes.ENUM('Requested', 'Approved', 'Cancelled'),
      allowNull: false,
      defaultValue: 'Requested',
    },
    occasionNotes: { type: DataTypes.TEXT },
    volunteerId: { type: DataTypes.INTEGER },
    guestName: { type: DataTypes.STRING(150) },
    guestEmail: { type: DataTypes.STRING(255) },
    guestPhone: { type: DataTypes.STRING(30) },
    approverId: { type: DataTypes.INTEGER },
    approvedAt: { type: DataTypes.DATE },
    ...timestampAttributes(),
  },
  modelOptions('langarBookings', [
    { name: 'idx_langar_date_status', fields: ['bookingDate', 'status'] },
  ])
);

const Notification = sequelize.define(
  'Notification',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    recipientUserId: { type: DataTypes.INTEGER, allowNull: false },
    isRead: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    langarBookingId: { type: DataTypes.INTEGER, allowNull: true },
    flyerId: { type: DataTypes.INTEGER, allowNull: true },
    uploadBatchId: { type: DataTypes.INTEGER, allowNull: true },
    ...timestampAttributes(),
  },
  {
    ...modelOptions('notifications', [
      { name: 'idx_notifications_recipient', fields: ['recipientUserId', 'isRead', 'createdAt'] },
    ]),
    validate: {
      exactlyOneTarget() {
        const targetCount = [
          this.langarBookingId,
          this.flyerId,
          this.uploadBatchId,
        ].filter((targetId) => targetId !== null && targetId !== undefined).length;

        if (targetCount !== 1) {
          throw new Error('A notification must have exactly one target.');
        }
      },
    },
  }
);

Event.belongsTo(User, { foreignKey: 'createdBy', as: 'creator', onDelete: 'SET NULL' });
UploadBatch.belongsTo(Event, { foreignKey: 'eventId', as: 'event', onDelete: 'CASCADE' });
UploadBatch.belongsTo(User, { foreignKey: 'uploaderId', as: 'uploader', onDelete: 'SET NULL' });
Photo.belongsTo(Event, { foreignKey: 'eventId', as: 'event', onDelete: 'CASCADE' });
Photo.belongsTo(UploadBatch, { foreignKey: 'batchId', as: 'batch', onDelete: 'CASCADE' });
Photo.belongsTo(User, { foreignKey: 'uploaderId', as: 'uploader', onDelete: 'SET NULL' });
Photo.belongsTo(User, { foreignKey: 'approverId', as: 'approver', onDelete: 'SET NULL' });
Flyer.belongsTo(Event, { foreignKey: 'eventId', as: 'event', onDelete: 'SET NULL' });
Flyer.belongsTo(User, { foreignKey: 'userId', as: 'creator', onDelete: 'CASCADE' });
LangarBooking.belongsTo(User, { foreignKey: 'volunteerId', as: 'volunteer', onDelete: 'SET NULL' });
LangarBooking.belongsTo(User, { foreignKey: 'approverId', as: 'approver', onDelete: 'SET NULL' });

Notification.belongsTo(User, { foreignKey: 'recipientUserId', as: 'recipient', onDelete: 'CASCADE' });
Notification.belongsTo(LangarBooking, { foreignKey: 'langarBookingId', as: 'langarBooking', onDelete: 'CASCADE' });
Notification.belongsTo(Flyer, { foreignKey: 'flyerId', as: 'flyer', onDelete: 'CASCADE' });
Notification.belongsTo(UploadBatch, { foreignKey: 'uploadBatchId', as: 'uploadBatch', onDelete: 'CASCADE' });

module.exports = {
  sequelize,
  User,
  Event,
  UploadBatch,
  Photo,
  Flyer,
  LangarBooking,
  Notification,
};
