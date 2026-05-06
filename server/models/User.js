import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  name:         { type: String, required: true },
  email:        { type: String, required: true, unique: true, lowercase: true, trim: true },
  password:     { type: String },
  role:         { type: String, enum: ['student', 'faculty', 'admin'], default: 'student' },
  rollNo:       { type: String, default: '' },
  enrollmentNo: { type: String, default: '' },
  courseIds:    [String],
  settings: {
    dailyStudyHours: { type: Number, default: 6 },
    theme:           { type: String, default: 'dark' },
    revisionReminder:{ type: Boolean, default: true },
    dailyReminder:   { type: Boolean, default: true },
    reminderTime:    { type: String, default: '08:00' },
    streakAlert:     { type: Boolean, default: true },
    weeklyReport:    { type: Boolean, default: true },
  },
  streak: {
    current:    { type: Number, default: 0 },
    longest:    { type: Number, default: 0 },
    lastActive: { type: String, default: null },
  },
  progress:  { type: Number, default: 0 },
  lastLogin: { type: Date },
}, { timestamps: true });

userSchema.pre('save', async function (next) {
  if (this.isModified('password') && this.password) {
    this.password = await bcrypt.hash(this.password, 10);
  }
  next();
});

userSchema.methods.comparePassword = function (plain) {
  if (!this.password) return Promise.resolve(false);
  return bcrypt.compare(plain, this.password);
};

export default mongoose.model('User', userSchema);
