import mongoose from 'mongoose';

const enrollmentSchema = new mongoose.Schema({
  studentId:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  courseId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  status:     { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
  requestedAt:{ type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

enrollmentSchema.index({ studentId: 1, status: 1 });

export default mongoose.model('Enrollment', enrollmentSchema);
