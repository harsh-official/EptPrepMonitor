import 'dotenv/config';
import mongoose from 'mongoose';

const collections = ['users', 'subjects', 'enrollments', 'studyplans', 'coursesubjects'];

await mongoose.connect(process.env.MONGODB_URI);
console.log('[DB] connected');

for (const name of collections) {
  try {
    const res = await mongoose.connection.db.collection(name).deleteMany({});
    console.log(`  ${name.padEnd(16)} deleted ${res.deletedCount}`);
  } catch (e) {
    console.log(`  ${name.padEnd(16)} skipped (${e.message})`);
  }
}

await mongoose.disconnect();
console.log('[DB] done');
