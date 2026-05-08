import mongoose from 'mongoose';

const activitySchema = new mongoose.Schema({
  id:    { type: String, required: true },
  label: { type: String, required: true },
  max:   { type: Number, required: true },
}, { _id: false });

const courseSubjectSchema = new mongoose.Schema({
  courseId:   { type: String, required: true, index: true },
  name:       { type: String, required: true },
  color:      { type: String, default: '#818cf8' },
  activities: [activitySchema],
}, { timestamps: true });

courseSubjectSchema.index({ courseId: 1, name: 1 }, { unique: true });

export default mongoose.model('CourseSubject', courseSubjectSchema);
