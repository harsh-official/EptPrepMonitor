// Pull a phone number out of a student record returned by the parent app.
//
// Phone lives under a different key in almost every parent record shape, and
// the fixed candidate list this used to probe (phone, mobile, phoneNumber,
// contact…) missed everything spelled otherwise — mobileNo, whatsapp,
// primaryContact, or a number nested one level down in a profile object. That
// is why so many local profiles ended up with a blank phone despite the parent
// holding one. Walk the record instead and take the first phone-shaped value
// under a phone-shaped key.

const PHONE_KEY_RE = /(phone|mobile|whatsapp|contact|msisdn)/i;

// Keys that merely contain a phone word but hold something else:
// "contactEmail", "phoneVerified", "contactAddress", "contactId".
const PHONE_KEY_REJECT_RE = /(email|verified|verify|otp|country|code|address|name|type|id$)/i;

const MAX_DEPTH = 4;

export function looksLikePhone(value) {
  if (value == null) return false;
  if (typeof value === 'boolean') return false;
  const raw = String(value).trim();
  if (!raw) return false;
  // Digits and dialling punctuation only. Without this a 24-character hex
  // ObjectId under a key like "contactId" reads as a 14-digit phone number.
  if (!/^[\d\s+().-]+$/.test(raw)) return false;
  const digits = raw.replace(/\D/g, '');
  // 7 is the shortest real subscriber number; 15 is the E.164 maximum.
  return digits.length >= 7 && digits.length <= 15;
}

function findPhone(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > MAX_DEPTH) return '';

  if (Array.isArray(node)) {
    for (const item of node) {
      const hit = findPhone(item, depth + 1);
      if (hit) return hit;
    }
    return '';
  }

  // Scalars at this level first, so a top-level `phone` beats one buried in an
  // unrelated nested object.
  for (const [key, value] of Object.entries(node)) {
    if (value && typeof value === 'object') continue;
    if (!PHONE_KEY_RE.test(key) || PHONE_KEY_REJECT_RE.test(key)) continue;
    if (looksLikePhone(value)) return String(value).trim().slice(0, 20);
  }

  for (const value of Object.values(node)) {
    if (value && typeof value === 'object') {
      const hit = findPhone(value, depth + 1);
      if (hit) return hit;
    }
  }
  return '';
}

/**
 * @param {object} record One entry from the parent's /api/search/students page.
 * @returns {string} The phone number, or '' when the record has none.
 */
export function extractPhone(record) {
  if (!record || typeof record !== 'object') return '';
  // The nested student object is the authoritative source; the wrapper may
  // carry a counsellor's or a guardian's number.
  return findPhone(record.studentId) || findPhone(record);
}
