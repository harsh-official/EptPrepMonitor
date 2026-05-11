import User from '../models/User.js';
import mongoose from 'mongoose';

// Build a fake parent JWT. Auth middleware decodes but does NOT verify the
// signature (we don't have the parent's secret), so any header + payload works.
function makeFakeParentJwt(claims) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const header  = b64({ alg: 'HS256', typ: 'JWT' });
  const payload = b64({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims });
  return `${header}.${payload}.sig`;
}

// Create a User row + matching fake parent JWT. Returns { token, id, user }.
export async function makeAuthedUser({
  role = 'student',
  email = 'user@example.com',
  name = 'User',
  parentId,
} = {}) {
  const pid = parentId || new mongoose.Types.ObjectId().toString();
  const user = await User.create({ parentId: pid, email, name, role });
  const token = makeFakeParentJwt({
    id: pid,
    email,
    ...(role === 'admin' ? { role: 'superAdmin' } : {}),
  });
  return { token, id: String(user._id), user };
}
