import { describe, it, expect } from 'vitest';
import { extractPhone, looksLikePhone } from '../services/parentPhone.js';

describe('extractPhone — parent record shapes', () => {
  it('reads the plain `phone` key', () => {
    expect(extractPhone({ studentId: { phone: '9876543210' } })).toBe('9876543210');
  });

  it('reads the shapes the old fixed candidate list already handled', () => {
    expect(extractPhone({ studentId: { mobile: '9876543210' } })).toBe('9876543210');
    expect(extractPhone({ studentId: { phoneNumber: '9876543210' } })).toBe('9876543210');
    expect(extractPhone({ studentId: { contactNumber: '9876543210' } })).toBe('9876543210');
  });

  it('reads the shapes the old list missed', () => {
    expect(extractPhone({ studentId: { mobileNo: '9876543210' } })).toBe('9876543210');
    expect(extractPhone({ studentId: { whatsappNumber: '9876543210' } })).toBe('9876543210');
    expect(extractPhone({ studentId: { primaryContact: '9876543210' } })).toBe('9876543210');
  });

  it('finds a number nested inside a profile object', () => {
    expect(extractPhone({
      studentId: { name: 'A', profile: { contact: { mobileNo: '+91 98765 43210' } } },
    })).toBe('+91 98765 43210');
  });

  it('falls back to the wrapper record when the student object has none', () => {
    expect(extractPhone({ studentId: { name: 'A' }, phone: '9876543210' })).toBe('9876543210');
  });

  it('prefers the student object over the wrapper', () => {
    expect(extractPhone({ studentId: { phone: '1111111111' }, phone: '2222222222' }))
      .toBe('1111111111');
  });

  it('keeps dialling punctuation intact', () => {
    expect(extractPhone({ studentId: { phone: '+91-98765-43210' } })).toBe('+91-98765-43210');
  });

  it('returns empty string when the record has no phone at all', () => {
    expect(extractPhone({ studentId: { name: 'A', email: 'a@b.com' } })).toBe('');
    expect(extractPhone({})).toBe('');
    expect(extractPhone(null)).toBe('');
  });
});

describe('extractPhone — values that only look like phone numbers', () => {
  it('ignores a hex ObjectId under a phone-ish key', () => {
    expect(extractPhone({ studentId: { contactId: '507f1f77bcf86cd799439011' } })).toBe('');
  });

  it('ignores a contact email', () => {
    expect(extractPhone({ studentId: { contactEmail: 'a@b.com' } })).toBe('');
  });

  it('ignores boolean and enum-ish companions', () => {
    expect(extractPhone({ studentId: { phoneVerified: true, contactType: 'mobile' } })).toBe('');
  });

  it('ignores a country dialling code on its own', () => {
    expect(extractPhone({ studentId: { phoneCountryCode: '+91' } })).toBe('');
  });

  it('skips a too-short or too-long digit string', () => {
    expect(extractPhone({ studentId: { phone: '12345' } })).toBe('');
    expect(extractPhone({ studentId: { phone: '12345678901234567890' } })).toBe('');
  });

  it('does not read a non-phone key that happens to hold a number', () => {
    expect(extractPhone({ studentId: { rollNumber: '9876543210' } })).toBe('');
  });

  it('caps a long value at 20 characters', () => {
    expect(extractPhone({ studentId: { phone: '+91 (988) 776-6554 ' } }).length).toBeLessThanOrEqual(20);
  });
});

describe('looksLikePhone', () => {
  it('accepts realistic numbers', () => {
    ['9876543210', '+919876543210', '+91 98765 43210', '(022) 2222-3333', '1234567']
      .forEach(v => expect(looksLikePhone(v)).toBe(true));
  });

  it('rejects everything else', () => {
    ['', '   ', 'not a phone', 'a@b.com', '123', null, undefined, true, '507f1f77bcf86cd799439011']
      .forEach(v => expect(looksLikePhone(v)).toBe(false));
  });
});
