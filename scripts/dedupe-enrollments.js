// One-shot cleanup: collapse duplicate (studentId, courseId) enrollment rows.
//
// Concurrent auto-enrol used to insert the same pair more than once, which put
// a student in the rankings twice. The unique index added to the Enrollment
// model cannot build while those duplicates exist, so run this once against the
// live database before (or right after) deploying:
//
//   node scripts/dedupe-enrollments.js
//
// Keeps the oldest row of each group — it carries the original requestedAt —
// and prefers an approved one if the oldest is not approved. Pass --dry to see
// what it would remove without writing anything.
import 'dotenv/config';
import mongoose from 'mongoose';

const dryRun = process.argv.includes('--dry');

await mongoose.connect(process.env.MONGODB_URI);
console.log(`[DB] connected${dryRun ? ' (dry run)' : ''}`);

const enrollments = mongoose.connection.db.collection('enrollments');

const groups = await enrollments.aggregate([
  { $group: {
      _id: { studentId: '$studentId', courseId: '$courseId' },
      ids: { $push: { id: '$_id', status: '$status', requestedAt: '$requestedAt' } },
      count: { $sum: 1 },
  } },
  { $match: { count: { $gt: 1 } } },
]).toArray();

let removed = 0;
for (const g of groups) {
  const sorted = [...g.ids].sort((a, b) => {
    // Approved wins, then oldest.
    if ((a.status === 'approved') !== (b.status === 'approved')) {
      return a.status === 'approved' ? -1 : 1;
    }
    return new Date(a.requestedAt || 0) - new Date(b.requestedAt || 0);
  });
  const [keep, ...drop] = sorted;
  console.log(`  ${g._id.studentId}/${g._id.courseId}: keeping ${keep.id}, removing ${drop.length}`);
  if (!dryRun && drop.length) {
    const res = await enrollments.deleteMany({ _id: { $in: drop.map(d => d.id) } });
    removed += res.deletedCount;
  } else {
    removed += drop.length;
  }
}

console.log(`[DB] ${groups.length} duplicated pairs, ${removed} rows ${dryRun ? 'would be removed' : 'removed'}`);

if (!dryRun) {
  try {
    await enrollments.createIndex({ studentId: 1, courseId: 1 }, { unique: true });
    console.log('[DB] unique index on (studentId, courseId) is in place');
  } catch (err) {
    console.error('[DB] index build failed:', err.message);
    process.exitCode = 1;
  }
}

await mongoose.disconnect();
console.log('[DB] done');
