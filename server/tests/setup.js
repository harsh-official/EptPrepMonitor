import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { invalidateRankingsCache } from '../routes/students.js';
import { clearCourseSubjectCache } from '../routes/courseSubjects.js';
import { clearCourseCache } from '../routes/courses.js';
import { invalidateUserCache } from '../middleware/auth.js';

let mongod;

// Start in-memory MongoDB — completely isolated from your Atlas cluster.
export async function connectTestDB() {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
}

// Wipe all collections between tests so each test starts clean. The in-process
// caches have to go too — otherwise a test reads rows the previous test wrote,
// which both flakes and hides real behaviour behind a stale response.
export async function clearTestDB() {
  for (const col of Object.values(mongoose.connection.collections)) {
    await col.deleteMany({});
  }
  invalidateRankingsCache();
  clearCourseSubjectCache();
  clearCourseCache();
  invalidateUserCache();
}

export async function closeTestDB() {
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
  await mongod.stop();
}
