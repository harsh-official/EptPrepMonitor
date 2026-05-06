import mongoose from 'mongoose';

const courseSchema = new mongoose.Schema({
  name:        { type: String, required: true },
  description: { type: String, default: '' },
  threshold:   { type: Number, default: 100 },
}, { timestamps: true });

export default mongoose.model('Course', courseSchema);
