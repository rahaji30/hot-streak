import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, cleanName, normalizeCode } from '@hs/protocol';
import { RoomManager, DEFAULT_CONFIG } from '../src/rooms.js';

const setup = () => {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms: number) => (t += ms) };
  const rm = new RoomManager(DEFAULT_CONFIG, clock.now);
  const room = rm.createRoom();
  return { rm, room, clock };
};

describe('room codes', () => {
  it('are 4 consonants from the safe alphabet and unique', () => {
    const rm = new RoomManager();
    const codes = new Set<string>();
    for (let i = 0; i < 500; i++) {
      const { code } = rm.createRoom();
      expect(code).toMatch(new RegExp(`^[${CODE_ALPHABET}]{4}$`));
      codes.add(code);
    }
    expect(codes.size).toBe(500);
  });

  it('normalizes typed codes', () => {
    expect(normalizeCode(' bc-df ')).toBe('BCDF');
    expect(normalizeCode('bcdfgh')).toBe('BCDF');
  });
});

describe('joining', () => {
  it('seats up to 8 players in order and rejects the 9th', () => {
    const { rm, room } = setup();
    for (let i = 0; i < 8; i++) {
      const r = rm.join(room.code, `P${i}`);
      expect(r.ok && r.player.seat).toBe(i);
    }
    const ninth = rm.join(room.code, 'P9');
    expect(ninth.ok).toBe(false);
    expect(!ninth.ok && ninth.error).toBe('ROOM_FULL');
  });

  it('accepts lowercase codes', () => {
    const { rm, room } = setup();
    expect(rm.join(room.code.toLowerCase(), 'Ana').ok).toBe(true);
  });

  it('rejects unknown rooms, blank names and duplicate names (case-insensitive)', () => {
    const { rm, room } = setup();
    expect(rm.join('ZZZZ', 'Ana')).toMatchObject({ ok: false, error: 'ROOM_NOT_FOUND' });
    expect(rm.join(room.code, '   ')).toMatchObject({ ok: false, error: 'NAME_INVALID' });
    rm.join(room.code, 'Grandpa');
    expect(rm.join(room.code, 'grandpa ')).toMatchObject({ ok: false, error: 'NAME_TAKEN' });
  });

  it('cleans names: trims, collapses spaces, caps length without splitting emoji', () => {
    expect(cleanName('  Aunt   Rosa  ')).toBe('Aunt Rosa');
    expect(Array.from(cleanName('🔥'.repeat(20))).length).toBe(14);
    expect(cleanName('a\u0007b')).toBe('ab');
  });

  it('fills the lowest free seat after someone leaves', () => {
    const { rm, room } = setup();
    const a = rm.join(room.code, 'A');
    rm.join(room.code, 'B');
    if (!a.ok) throw new Error();
    rm.leave(room, a.player.id);
    const c = rm.join(room.code, 'C');
    expect(c.ok && c.player.seat).toBe(0);
  });

  it('blocks new joins when locked, but a returning player still gets back in', () => {
    const { rm, room } = setup();
    const a = rm.join(room.code, 'A');
    if (!a.ok) throw new Error();
    rm.disconnect(room, a.player.id);
    rm.setLocked(room, true);
    expect(rm.join(room.code, 'B')).toMatchObject({ ok: false, error: 'ROOM_LOCKED' });
    expect(rm.join(room.code, '', a.player.token)).toMatchObject({ ok: true, rejoined: true });
  });
});

describe('reconnect (refresh keeps the seat)', () => {
  it('same token → same player, same seat, same name', () => {
    const { rm, room } = setup();
    rm.join(room.code, 'A');
    const b = rm.join(room.code, 'B');
    if (!b.ok) throw new Error();
    rm.disconnect(room, b.player.id);
    expect(room.players.find((p) => p.id === b.player.id)?.connected).toBe(false);
    const back = rm.join(room.code, 'whatever', b.player.token);
    expect(back).toMatchObject({ ok: true, rejoined: true });
    if (!back.ok) throw new Error();
    expect(back.player.id).toBe(b.player.id);
    expect(back.player.seat).toBe(1);
    expect(back.player.name).toBe('B');
    expect(back.player.connected).toBe(true);
    expect(room.players).toHaveLength(2);
  });

  it('lobby seat is released after the hold window, not before', () => {
    const { rm, room, clock } = setup();
    const a = rm.join(room.code, 'A');
    if (!a.ok) throw new Error();
    rm.disconnect(room, a.player.id);
    clock.advance(DEFAULT_CONFIG.lobbySeatHoldMs - 1);
    rm.expireSeats(room);
    expect(room.players).toHaveLength(1);
    clock.advance(2);
    rm.expireSeats(room);
    expect(room.players).toHaveLength(0);
  });

  it('once the game starts, seats are held indefinitely and new players are refused', () => {
    const { rm, room, clock } = setup();
    const a = rm.join(room.code, 'A');
    rm.join(room.code, 'B');
    if (!a.ok) throw new Error();
    expect(rm.start(room).ok).toBe(true);
    expect(room.phase).toBe('AVATARS');
    rm.disconnect(room, a.player.id);
    clock.advance(DEFAULT_CONFIG.lobbySeatHoldMs * 10);
    rm.expireSeats(room);
    expect(room.players).toHaveLength(2);
    expect(rm.join(room.code, 'Late')).toMatchObject({ ok: false, error: 'GAME_STARTED' });
    expect(rm.join(room.code, '', a.player.token)).toMatchObject({ ok: true, rejoined: true });
  });
});

describe('host controls', () => {
  it('start needs 2 players', () => {
    const { rm, room } = setup();
    rm.join(room.code, 'Solo');
    expect(rm.start(room).ok).toBe(false);
  });

  it('kicked players cannot rejoin with their token', () => {
    const { rm, room } = setup();
    const a = rm.join(room.code, 'A');
    if (!a.ok) throw new Error();
    rm.kick(room, a.player.id);
    expect(room.players).toHaveLength(0);
    expect(rm.join(room.code, 'A', a.player.token)).toMatchObject({ ok: false, error: 'KICKED' });
  });

  it('host can resume only with the right token', () => {
    const { rm, room } = setup();
    room.hostConnected = false;
    expect(rm.resumeHost(room.code, 'nope')).toBeNull();
    expect(rm.resumeHost(room.code, room.hostToken)?.hostConnected).toBe(true);
  });

  it('back to lobby unlocks', () => {
    const { rm, room } = setup();
    rm.join(room.code, 'A');
    rm.join(room.code, 'B');
    rm.start(room);
    rm.backToLobby(room);
    expect(room.phase).toBe('LOBBY');
    expect(room.locked).toBe(false);
  });

  it('snapshots never leak tokens', () => {
    const { rm, room } = setup();
    rm.join(room.code, 'A');
    const snap = JSON.stringify(rm.snapshot(room, 'http://x:3000'));
    expect(snap).not.toContain(room.players[0].token);
    expect(snap).not.toContain(room.hostToken);
  });
});

describe('sweep', () => {
  it('drops abandoned rooms only', () => {
    const { rm, room, clock } = setup();
    const live = rm.createRoom();
    room.hostConnected = false;
    clock.advance(DEFAULT_CONFIG.idleRoomTtlMs + 1);
    expect(rm.sweep()).toEqual([room.code]);
    expect(rm.get(live.code)).toBeDefined();
  });
});
