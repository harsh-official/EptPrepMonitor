// Rebuild Enrollment.totalPoints from the Subject documents it summarises.
//
// The leaderboard reads that denormalised score instead of aggregating every
// subject on every request. It is maintained on write, so this only needs
// running when something wrote subjects behind the API's back: the first
// deploy after the field was introduced, a restore from backup, or a manual
// database edit. Safe and idempotent — run it as often as you like.
//
//   node scripts/backfill-enrollment-scores.js
//
// The server also runs this once in the background at startup, so a normal
// deploy needs no manual step.

import 'dotenv/config';
import mongoose from 'mongoose';
import { backfillAllScores } from '../server/services/enrollmentScore.js';

const uri = process.env.MONGODB_URI || process.env.MONGO_URI;
if (!uri) {
  console.error('Set MONGODB_URI in the environment (or server/.env) first.');
  process.exit(1);
}

await mongoose.connect(uri);
console.log('Connected. Rebuilding enrolment scores…');

const started = Date.now();
const corrected = await backfillAllScores();

console.log(`Done in ${Date.now() - started}ms — ${corrected} enrolment row(s) corrected.`);
await mongoose.disconnect();
