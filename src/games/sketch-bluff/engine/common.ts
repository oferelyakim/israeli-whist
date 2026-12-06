/**
 * Pieces every party game's engine shares: player lists, the version-bumping
 * transition helper, timers, and the no-repeat random picker.
 */
import type { GameState, PartyRoom, RoomUpdates } from '../types';
import { SCORES_MS } from '../types';

export type Rng = () => number;

export function playersByJoin(room: PartyRoom): string[] {
  return Object.entries(room.players ?? {})
    .sort(([, a], [, b]) => a.joinedAt - b.joinedAt)
    .map(([uid]) => uid);
}

/** Highest score first. */
export function rankedPlayers(room: PartyRoom): string[] {
  return playersByJoin(room).sort((a, b) => (room.players![b].score ?? 0) - (room.players![a].score ?? 0));
}

export function connectedPlayers(room: PartyRoom): string[] {
  return playersByJoin(room).filter((uid) => room.players?.[uid]?.connected);
}

export function isConnected(room: PartyRoom, uid: string): boolean {
  return room.players?.[uid]?.connected === true;
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Pick `count` random items whose ids are not in `used`, and return the new
 * used list. Items are drawn in random order, never in list order, so a new
 * room never opens on the same prompts. When this pool runs dry only its own
 * ids are forgotten: the other games' history stays.
 */
export function pickFresh<T extends { id: string }>(
  pool: readonly T[],
  used: readonly string[],
  count: number,
  rng: Rng
): { picked: T[]; used: string[] } {
  const usedSet = new Set(used);
  let fresh = pool.filter((item) => !usedSet.has(item.id));
  if (fresh.length < count) {
    const poolIds = new Set(pool.map((item) => item.id));
    for (const id of [...usedSet]) if (poolIds.has(id)) usedSet.delete(id);
    fresh = [...pool];
  }
  const picked = shuffle(fresh, rng).slice(0, count);
  for (const item of picked) usedSet.add(item.id);
  return { picked, used: [...usedSet] };
}

export function nextGame(game: GameState, patch: Partial<GameState>): GameState {
  // forceAdvance only ever applies to the phase it was set in.
  const merged: GameState = { ...game, forceAdvance: undefined, ...patch, version: game.version + 1 };
  // RTDB rejects undefined values; drop them instead of writing them.
  return Object.fromEntries(
    Object.entries(merged).filter(([, v]) => v !== undefined)
  ) as unknown as GameState;
}

export function lobbyGame(version = 0): GameState {
  return {
    phase: 'LOBBY',
    round: 0,
    deadline: 0,
    paused: false,
    pausedRemaining: 0,
    version,
    turnIndex: 0,
  };
}

export function timedOut(game: GameState, now: number, grace: number): boolean {
  return game.deadline > 0 && now >= game.deadline + grace;
}

export function finished(game: GameState, now: number, grace: number): boolean {
  return game.forceAdvance === true || timedOut(game, now, grace);
}

/** Per-turn fields every game clears when a new phase sequence starts. */
export const CLEAR_TURN: Partial<GameState> = {
  options: undefined,
  truthFinders: undefined,
  reveal: undefined,
};

export function beginScores(game: GameState, now: number): RoomUpdates {
  return { game: nextGame(game, { ...CLEAR_TURN, phase: 'SCORES', deadline: now + SCORES_MS }) };
}

/** Score writes for a reveal: `players/{uid}/score` for everyone who gained points. */
export function scoreUpdates(room: PartyRoom, deltas: Record<string, number> = {}): RoomUpdates {
  const updates: RoomUpdates = {};
  for (const [uid, delta] of Object.entries(deltas)) {
    const player = room.players?.[uid];
    if (player && delta !== 0) updates[`players/${uid}/score`] = player.score + delta;
  }
  return updates;
}

export function addPoints(deltas: Record<string, number>, uid: string, points: number): void {
  deltas[uid] = (deltas[uid] ?? 0) + points;
}
