// Inspect and correct user roles directly in the database.
//
// Needed because the old auth path accepted an X-EPT-Role: admin request
// header and wrote the promotion to the database permanently. Any account
// promoted that way is still an admin — the fix stops it happening again but
// deliberately does not auto-demote, since the token is the only role signal
// and demoting on its absence would lock out every real admin.
//
//   node scripts/set-role.js --list
//   node scripts/set-role.js --email someone@example.com --role student
//   node scripts/set-role.js --email someone@example.com --role admin
//
// Add --dry to preview a change without writing it.
import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../server/models/User.js';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? null : process.argv[i + 1];
}
const listOnly = process.argv.includes('--list');
const dryRun   = process.argv.includes('--dry');
const email    = arg('email');
const role     = arg('role');

await mongoose.connect(process.env.MONGODB_URI);

async function listAdmins() {
  const admins = await User.find({ role: 'admin' })
    .select('name email phone createdAt updatedAt')
    .sort({ updatedAt: -1 })
    .lean();
  console.log(`\n${admins.length} account(s) with role=admin — check every one of these is meant to be staff:\n`);
  for (const a of admins) {
    const changed = a.updatedAt ? new Date(a.updatedAt).toISOString().slice(0, 16).replace('T', ' ') : '?';
    console.log(`  ${(a.email || '—').padEnd(38)} ${(a.name || '').padEnd(24)} last changed ${changed}`);
  }
  console.log('');
}

if (listOnly || (!email && !role)) {
  await listAdmins();
  if (!listOnly) console.log('Nothing to change. Pass --email and --role to set one.\n');
} else if (!email || !['student', 'admin'].includes(role)) {
  console.error('Usage: node scripts/set-role.js --email <address> --role <student|admin> [--dry]');
  process.exitCode = 1;
} else {
  const user = await User.findOne({ email: String(email).toLowerCase().trim() });
  if (!user) {
    console.error(`No user with email ${email}`);
    process.exitCode = 1;
  } else if (user.role === role) {
    console.log(`${user.email} is already ${role} — nothing to do.`);
  } else {
    console.log(`${user.email}: ${user.role} → ${role}${dryRun ? '  (dry run, not written)' : ''}`);
    if (!dryRun) {
      user.role = role;
      await user.save();
      console.log('Saved. The API caches the user for up to 60s, so allow a minute.');
    }
  }
}

await mongoose.disconnect();
