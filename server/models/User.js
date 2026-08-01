import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  parentId:     { type: String, unique: true, sparse: true, index: true },
  name:         { type: String, required: true },
  email:        { type: String, required: true, unique: true, lowercase: true, trim: true },
  role:         { type: String, enum: ['student', 'admin'], default: 'student' },
  rollNo:       { type: String, default: '' },
  enrollmentNo: { type: String, default: '' },
  phone:        { type: String, default: '' },
  courseIds:    [String],
  settings: {
    dailyStudyHours: { type: Number, default: 6 },
    theme:           { type: String, default: 'dark' },
    revisionReminder:{ type: Boolean, default: true },
    dailyReminder:   { type: Boolean, default: true },
    reminderTime:    { type: String, default: '08:00' },
    streakAlert:     { type: Boolean, default: true },
    weeklyReport:    { type: Boolean, default: true },
    // The settings page has always written these three, but they were missing
    // here — strict mode dropped them on save, so the study-time dropdown and
    // both admin toggles silently reverted on every reload.
    preferredTime:   { type: String, default: 'morning' },
    adminDigest:     { type: Boolean, default: true },
    errorReports:    { type: Boolean, default: true },
  },
  streak: {
    current:    { type: Number, default: 0 },
    longest:    { type: Number, default: 0 },
    lastActive: { type: String, default: null },
  },
  progress:  { type: Number, default: 0 },
  lastLogin: { type: Date },
}, { timestamps: true });

export default mongoose.model('User', userSchema);
