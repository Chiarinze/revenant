import { describe, it, expect } from 'vitest';
import { generateSpaceId, isValidSpaceId, normalizeKey } from './index.js';

describe('public API', () => {
  it('exports isValidSpaceId, which accepts generated IDs and rejects bad ones', () => {
    expect(isValidSpaceId(generateSpaceId())).toBe(true);
    expect(isValidSpaceId('short')).toBe(false);
    expect(isValidSpaceId('has spaces in it, too long ok')).toBe(false);
  });

  it('exports normalizeKey', () => {
    expect(normalizeKey('Rice (50 kg)')).toBe('rice50kg');
  });
});
