/**
 * The host's game logic: pure functions of the room snapshot and the server
 * clock that return the multi-path update to write next.
 *
 * Nothing here keeps state of its own, so a host page that reloads (or a TV
 * browser that drops off wifi for a minute) resumes from the database as if
 * nothing happened. Only the host client calls these; phones only write their
 * own drawings, fakes and votes.
 */
import { PROMPTS, promptById } from '../data/prompts';
import type {
  BilingualText,
  GameState,
  PartyRoom,
  RevealResult,
  RoomUpdates,
  VoteOption,
} from '../types';
import {
  GRACE_MS,
  REVEAL_MS,
  SCORES_MS,
  SCORE_ARTIST,
  SCORE_FOOL,
  SCORE_TRUTH,
  roundKey,
  turnKey,
} from '../types';
import { sameTitle } from './normalize';

export type Rng = () => number;

export const MIN_PLAYERS = 2;

// ─── Helpers ───────────────────────────────────────────────────────────────

export function playersByJoin(room: PartyRoom): string[] {
  return Object.entries(room.players ?? {})
    .sort(([, a], [, b]) => a.joinedAt - b.joinedAt)
    .map(([uid]) => uid);
}

export function connectedPlayers(room: PartyRoom): string[] {
  return playersByJoin(room).filter((uid) => room.players?.[uid]?.connected);
}

function isConnected(room: PartyRoom, uid: string): boolean {
  return room.players?.[uid]?.connected === true;
}

function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function currentArtist(game: GameState): string | null {
  return game.turnOrder?.[game.turnIndex] ?? null;
}

export function currentTurnKey(game: GameState): string | null {
  const artist = currentArtist(game);
  return artist ? turnKey(game.round, artist) : null;
}

/** The real title for a turn: the translator's version if it has landed, else the prompt pair. */
export function realTitleFor(room: PartyRoom, round: number, artist: string): BilingualText | null {
  const rewritten = room.realTitles?.[turnKey(round, artist)];
  if (rewritten) return rewritten;
  const secret = room.secret?.[artist];
  if (!secret || secret.round !== round) return null;
  const prompt = promptById(secret.promptId);
  return prompt ? { en: prompt.en, he: prompt.he } : null;
}

function timedOut(game: GameState, now: number, grace: number): boolean {
  return game.deadline > 0 && now >= game.deadline + grace;
}

function nextGame(game: GameState, patch: Partial<GameState>): GameState {
  const merged: GameState = { ...game, ...patch, version: game.version + 1 };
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

// ─── Phase starts ──────────────────────────────────────────────────────────

function beginDraw(room: PartyRoom, game: GameState, round: number, now: number, rng: Rng): RoomUpdates {
  const players = connectedPlayers(room);
  const used = new Set(game.usedPrompts ?? []);
  let pool = shuffle(PROMPTS.filter((p) => !used.has(p.id)), rng);
  if (pool.length < players.length) {
    // Ran out of fresh prompts in a long game: start reusing them.
    used.clear();
    pool = shuffle(PROMPTS, rng);
  }

  // One object, not per-uid paths: a multi-path update may not touch both
  // `secret` and `secret/{uid}`, and this also drops last round's prompts.
  const secret: Record<string, { promptId: string; round: number }> = {};
  players.forEach((uid, i) => {
    secret[uid] = { promptId: pool[i].id, round };
    used.add(pool[i].id);
  });
  const updates: RoomUpdates = { secret };

  updates.game = nextGame(game, {
    phase: 'DRAW',
    round,
    deadline: now + room.settings.drawSeconds * 1000,
    paused: false,
    pausedRemaining: 0,
    roundPlayers: players,
    turnOrder: undefined,
    turnIndex: 0,
    options: undefined,
    truthFinders: undefined,
    reveal: undefined,
    usedPrompts: [...used],
  });
  return updates;
}

function beginFake(room: PartyRoom, game: GameState, turnOrder: string[], turnIndex: number, now: number): RoomUpdates {
  return {
    game: nextGame(game, {
      phase: 'FAKE',
      turnOrder,
      turnIndex,
      deadline: now + room.settings.fakeSeconds * 1000,
      options: undefined,
      truthFinders: undefined,
      reveal: undefined,
    }),
  };
}

function beginScores(game: GameState, now: number): RoomUpdates {
  return {
    game: nextGame(game, {
      phase: 'SCORES',
      deadline: now + SCORES_MS,
      options: undefined,
      truthFinders: undefined,
      reveal: undefined,
    }),
  };
}

/** Build the voting board: the real title plus every distinct fake, shuffled. */
export function buildOptions(
  room: PartyRoom,
  game: GameState,
  rng: Rng
): { options: VoteOption[]; truthFinders: string[] } {
  const artist = currentArtist(game);
  const tk = currentTurnKey(game);
  if (!artist || !tk) return { options: [], truthFinders: [] };

  const real = realTitleFor(room, game.round, artist);
  const options: VoteOption[] = [];
  const truthFinders: string[] = [];
  if (real) options.push({ id: 'truth', en: real.en, he: real.he, isTruth: true, authors: [] });

  const fakes = Object.entries(room.fakes?.[tk] ?? {})
    .filter(([uid]) => uid !== artist)
    .sort(([, a], [, b]) => a.at - b.at);

  for (const [uid, fake] of fakes) {
    if (real && sameTitle(fake, real)) {
      truthFinders.push(uid);
      continue;
    }
    const twin = options.find((o) => !o.isTruth && sameTitle(o, fake));
    if (twin) {
      twin.authors = [...(twin.authors ?? []), uid];
      continue;
    }
    options.push({ id: `f_${uid}`, en: fake.en, he: fake.he, isTruth: false, authors: [uid] });
  }

  return { options: shuffle(options, rng), truthFinders };
}

export function computeReveal(room: PartyRoom, game: GameState): RevealResult {
  const artist = currentArtist(game);
  const tk = currentTurnKey(game);
  const votesByOption: Record<string, string[]> = {};
  const deltas: Record<string, number> = {};
  if (!artist || !tk) return { votesByOption, deltas };

  const add = (uid: string, points: number) => {
    deltas[uid] = (deltas[uid] ?? 0) + points;
  };
  const options = game.options ?? [];
  const finders = new Set(game.truthFinders ?? []);

  for (const uid of finders) {
    add(uid, SCORE_TRUTH);
    add(artist, SCORE_ARTIST);
  }

  for (const [voter, optionId] of Object.entries(room.votes?.[tk] ?? {})) {
    if (voter === artist || finders.has(voter)) continue;
    const option = options.find((o) => o.id === optionId);
    if (!option) continue;
    if ((option.authors ?? []).includes(voter)) continue; // no points for voting for your own lie
    votesByOption[option.id] = [...(votesByOption[option.id] ?? []), voter];
    if (option.isTruth) {
      add(voter, SCORE_TRUTH);
      add(artist, SCORE_ARTIST);
    } else {
      for (const author of option.authors ?? []) add(author, SCORE_FOOL);
    }
  }

  return { votesByOption, deltas };
}

function beginReveal(room: PartyRoom, game: GameState, now: number): RoomUpdates {
  const reveal = computeReveal(room, game);
  const updates: RoomUpdates = {};
  for (const [uid, delta] of Object.entries(reveal.deltas)) {
    const player = room.players?.[uid];
    if (player) updates[`players/${uid}/score`] = player.score + delta;
  }
  updates.game = nextGame(game, { phase: 'REVEAL', deadline: now + REVEAL_MS, reveal });
  return updates;
}

// ─── The tick ──────────────────────────────────────────────────────────────

/** Advance the game if the current phase is finished. Returns null when there is nothing to do. */
export function step(room: PartyRoom, now: number, rng: Rng): RoomUpdates | null {
  const game = room.game;
  if (game.paused) return null;

  switch (game.phase) {
    case 'LOBBY':
    case 'FINAL':
      return null;

    case 'DRAW': {
      const drawings = room.drawings?.[roundKey(game.round)] ?? {};
      const players = game.roundPlayers ?? [];
      const waiting = players.filter((uid) => isConnected(room, uid) && !drawings[uid]);
      if (waiting.length > 0 && !timedOut(game, now, GRACE_MS)) return null;
      const artists = shuffle(players.filter((uid) => drawings[uid]), rng);
      if (artists.length === 0) return beginScores(game, now);
      return beginFake(room, game, artists, 0, now);
    }

    case 'FAKE': {
      const artist = currentArtist(game);
      const tk = currentTurnKey(game);
      if (!artist || !tk) return beginScores(game, now);
      const fakes = room.fakes?.[tk] ?? {};
      const waiting = (game.roundPlayers ?? []).filter(
        (uid) => uid !== artist && isConnected(room, uid) && !fakes[uid]
      );
      if (waiting.length > 0 && !timedOut(game, now, GRACE_MS)) return null;

      const { options, truthFinders } = buildOptions(room, game, rng);
      // Nothing to choose between (nobody bluffed): straight to the reveal.
      if (options.length < 2) return beginReveal(room, { ...game, options, truthFinders }, now);
      return {
        game: nextGame(game, {
          phase: 'VOTE',
          options,
          truthFinders,
          deadline: now + room.settings.voteSeconds * 1000,
        }),
      };
    }

    case 'VOTE': {
      const artist = currentArtist(game);
      const tk = currentTurnKey(game);
      if (!artist || !tk) return beginScores(game, now);
      const votes = room.votes?.[tk] ?? {};
      const finders = new Set(game.truthFinders ?? []);
      const waiting = (game.roundPlayers ?? []).filter(
        (uid) => uid !== artist && !finders.has(uid) && isConnected(room, uid) && !votes[uid]
      );
      if (waiting.length > 0 && !timedOut(game, now, GRACE_MS)) return null;
      return beginReveal(room, game, now);
    }

    case 'REVEAL': {
      if (!timedOut(game, now, 0)) return null;
      const order = game.turnOrder ?? [];
      if (game.turnIndex + 1 < order.length) return beginFake(room, game, order, game.turnIndex + 1, now);
      return beginScores(game, now);
    }

    case 'SCORES': {
      if (!timedOut(game, now, 0)) return null;
      if (game.round < room.settings.rounds) return beginDraw(room, game, game.round + 1, now, rng);
      return { game: nextGame(game, { phase: 'FINAL', deadline: 0 }) };
    }
  }
}

// ─── Host commands ─────────────────────────────────────────────────────────

/** Start (or restart) a game: scores back to zero, round 1 drawing begins. */
export function startGame(room: PartyRoom, now: number, rng: Rng): RoomUpdates | null {
  if (room.game.phase !== 'LOBBY' && room.game.phase !== 'FINAL') return null;
  if (connectedPlayers(room).length < MIN_PLAYERS) return null;
  const updates: RoomUpdates = { drawings: null, fakes: null, votes: null, realTitles: null };
  for (const uid of playersByJoin(room)) updates[`players/${uid}/score`] = 0;
  const fresh = { ...lobbyGame(room.game.version), usedPrompts: room.game.usedPrompts };
  return { ...updates, ...beginDraw(room, fresh, 1, now, rng) };
}

export function pauseGame(room: PartyRoom, now: number): RoomUpdates | null {
  const game = room.game;
  if (game.paused || game.deadline === 0) return null;
  return {
    game: nextGame(game, { paused: true, pausedRemaining: Math.max(0, game.deadline - now) }),
  };
}

export function resumeGame(room: PartyRoom, now: number): RoomUpdates | null {
  const game = room.game;
  if (!game.paused) return null;
  return {
    game: nextGame(game, { paused: false, deadline: now + game.pausedRemaining, pausedRemaining: 0 }),
  };
}

/** End the current phase now, as if its timer ran out. */
export function skipPhase(room: PartyRoom, now: number): RoomUpdates | null {
  const game = room.game;
  if (game.phase === 'LOBBY' || game.phase === 'FINAL') return null;
  return {
    game: nextGame(game, { paused: false, pausedRemaining: 0, deadline: now - GRACE_MS - 1 }),
  };
}

export function endGame(room: PartyRoom): RoomUpdates | null {
  if (room.game.phase === 'LOBBY' || room.game.phase === 'FINAL') return null;
  return { game: nextGame(room.game, { phase: 'FINAL', deadline: 0, paused: false, pausedRemaining: 0 }) };
}

export function backToLobby(room: PartyRoom): RoomUpdates {
  return {
    game: { ...lobbyGame(room.game.version + 1), ...(room.game.usedPrompts ? { usedPrompts: room.game.usedPrompts } : {}) },
    secret: null,
    drawings: null,
    fakes: null,
    votes: null,
    realTitles: null,
  };
}
