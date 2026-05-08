import mongoose from 'mongoose';

const studyPlanSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  date:      { type: String, required: true, index: true },
  subject:   String,
  topic:     String,
  type:      String,
  startTime: String,
  endTime:   String,
  completed: { type: Boolean, default: false },
}, { timestamps: true });

studyPlanSchema.index({ userId: 1, date: 1 });

export default mongoose.model('StudyPlan', studyPlanSchema);
