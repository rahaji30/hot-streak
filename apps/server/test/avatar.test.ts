import { describe, expect, it } from 'vitest';
import { CLASSIC, cleanAvatar, randomAvatar, toClassic, EXTRAS, MAX_EXTRAS } from '@hs/protocol';
import { TEAMS } from '../../web/src/lib/teams';

const v1 = {
  skin: '#d29a6c', hair: '#2a1b12', hairStyle: 'curly', faceShape: 'oval', eyes: 'dots', brows: 'flat', mouth: 'grin', nose: 'button',
  glasses: 'none', facialHair: 'none', accessory: 'cap', exaggerate: 0.5,
  jersey: { league: 'NBA', abbr: 'LAL', primary: '#552583', secondary: '#fdb927', number: 23 },
};

describe('character data', () => {
  it('loads a v1 character unchanged, wearing its jersey, with the old accessory carried over as headwear', () => {
    const a = cleanAvatar(v1)!;
    expect(a.jersey).toEqual(v1.jersey);
    expect(a.outfit).toBe('jersey');
    expect(a.headwear).toBe('cap');
    for (const k of ['skin', 'hair', 'hairStyle', 'faceShape', 'eyes', 'brows', 'mouth', 'nose', 'glasses', 'facialHair', 'exaggerate'] as const) expect(a[k]).toEqual((v1 as Record<string, unknown>)[k]);
  });

  it('keeps every jersey option: all leagues, every team, numbers 0–99, and "No team"', () => {
    for (const league of ['NFL', 'NBA', 'MLS'] as const) {
      for (const [abbr, , primary, secondary] of TEAMS[league]) {
        const a = cleanAvatar({ ...v1, jersey: { league, abbr, primary, secondary, number: 7 } })!;
        expect(a.jersey).toEqual({ league, abbr, primary, secondary, number: 7 });
      }
    }
    expect(cleanAvatar({ ...v1, jersey: { ...v1.jersey, number: 150 } })!.jersey.number).toBe(99);
    expect(cleanAvatar({ ...v1, jersey: { ...v1.jersey, league: 'NONE', abbr: 'SAR' } })!.jersey.league).toBe('NONE');
  });

  it('random characters are valid and only use the original option set, always in their jersey', () => {
    for (let i = 0; i < 300; i++) {
      const r = randomAvatar(Math.random, 'Pat');
      expect(cleanAvatar(r)).toEqual(r);
      expect(r.outfit).toBe('jersey');
      for (const k of Object.keys(CLASSIC) as (keyof typeof CLASSIC)[]) expect((CLASSIC[k] as readonly string[]).includes(r[k])).toBe(true);
    }
  });

  it('toClassic folds newer choices back onto the original set without touching the jersey', () => {
    const fancy = cleanAvatar({ ...v1, hairStyle: 'mullet', outfit: 'banana', headwear: 'cone', extras: ['plunger'], eyes: 'star' })!;
    const c = toClassic(fancy);
    expect(c.outfit).toBe('jersey');
    expect(c.hairStyle).toBe('long');
    expect(c.extras).toEqual([]);
    expect(c.eyes).toBe('dots');
    expect(c.accessory).toBe('cap');
    expect(c.jersey).toEqual(v1.jersey);
  });

  it('rejects junk and caps extras', () => {
    const a = cleanAvatar({ ...v1, outfit: 'tuxedo-of-doom', headwear: '<script>', extras: [...EXTRAS, 'laser'], exaggerate: 9 })!;
    expect(a.outfit).toBe('jersey');
    expect(a.headwear).toBe('cap');
    expect(a.extras.length).toBe(MAX_EXTRAS);
    expect(a.extras).not.toContain('laser');
    expect(a.exaggerate).toBe(1.5);
    expect(cleanAvatar(null)).toBeNull();
  });
});
