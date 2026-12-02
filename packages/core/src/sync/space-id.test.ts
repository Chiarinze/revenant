import { describe, it, expect } from 'vitest';
import { generateSpaceId, isValidSpaceId } from './space-id.js';

describe('generateSpaceId', () => {
  it('returns 22 characters', () => {
    expect(generateSpaceId()).toHaveLength(22);
  });

  it('uses only URL-safe characters', () => {
    for (let i = 0; i < 200; i++) {
      expect(generateSpaceId()).toMatch(/^[A-Za-z0-9_-]{22}$/);
    }
  });

  it('produces no duplicates over many calls', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 5000; i++) ids.add(generateSpaceId());
    expect(ids.size).toBe(5000);
  });

  it('generates ids that pass isValidSpaceId', () => {
    expect(isValidSpaceId(generateSpaceId())).toBe(true);
  });
});

describe('isValidSpaceId', () => {
  it('accepts 16 and 64 characters', () => {
    expect(isValidSpaceId('a'.repeat(16))).toBe(true);
    expect(isValidSpaceId('a'.repeat(64))).toBe(true);
  });

  it('rejects 15 and 65 characters', () => {
    expect(isValidSpaceId('a'.repeat(15))).toBe(false);
    expect(isValidSpaceId('a'.repeat(65))).toBe(false);
  });

  it('rejects characters outside the set', () => {
    expect(isValidSpaceId('a'.repeat(15) + '/')).toBe(false);
    expect(isValidSpaceId('a'.repeat(15) + ' ')).toBe(false);
    expect(isValidSpaceId('a'.repeat(15) + '.')).toBe(false);
    expect(isValidSpaceId('a'.repeat(15) + 'é')).toBe(false);
  });

  it('accepts underscore and hyphen', () => {
    expect(isValidSpaceId('a_b-c_d-e_f-g_h-i')).toBe(true);
  });

  it('rejects the empty string', () => {
    expect(isValidSpaceId('')).toBe(false);
  });
});
