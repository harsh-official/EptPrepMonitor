import mongoose from 'mongoose';

const defaultActivitySchema = new mongoose.Schema({
  id:    { type: String, required: true },
  label: { type: String, required: true },
  max:   { type: Number, required: true },
}, { _id: false });

const courseSchema = new mongoose.Schema({
  name:        { type: String, required: true },
  description: { type: String, default: '' },
  threshold:   { type: Number, default: 100 },
  // Per-course default activity template. New subjects created under this
  // course start from this list (falls back to the global default when empty).
  defaultActivities: { type: [defaultActivitySchema], default: undefined },
}, { timestamps: true });

export default mongoose.model('Course', courseSchema);
