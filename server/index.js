import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { backfillAllScores } from './services/enrollmentScore.js';
import app from './app.js';

await connectDB();

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`[Server] running on port ${PORT}`));

// The leaderboard reads a denormalised score off each enrolment. It is kept up
// to date on write, but a database that predates the field — or one restored
// from a backup, or edited by a script — would serve an all-zero leaderboard
// until someone remembered to run the backfill. Do it here instead, once, in
// the background so it never delays the first request.
if (mongoose.connection.readyState === 1) {
  setTimeout(() => {
    backfillAllScores()
      .then(n => { if (n) console.log(`[Scores] backfilled ${n} enrolment row(s)`); })
      .catch(err => console.error('[Scores] startup backfill failed:', err.message));
  }, 2000);
}
