import mongoose from 'mongoose';

const activitySchema = new mongoose.Schema({
  id:    { type: String, required: true },
  label: { type: String, required: true },
  max:   { type: Number, required: true },
  value: { type: Number, default: 0 },
}, { _id: false });

const subjectSchema = new mongoose.Schema({
  userId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  name:     { type: String, required: true },
  color:    { type: String, default: '#818cf8' },
  isCustom: { type: Boolean, default: false },
  courseId: { type: String, required: true, index: true },
  activities: [activitySchema],
}, { timestamps: true });

// Common compound query: userId + courseId
subjectSchema.index({ userId: 1, courseId: 1 });

export default mongoose.model('Subject', subjectSchema);
