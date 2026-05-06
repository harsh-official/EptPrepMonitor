import mongoose from 'mongoose';

const studyPlanSchema = new mongoose.Schema({
  userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  date:      { type: String, required: true },
  subject:   String,
  topic:     String,
  type:      String,
  startTime: String,
  endTime:   String,
  completed: { type: Boolean, default: false },
}, { timestamps: true });

export default mongoose.model('StudyPlan', studyPlanSchema);
