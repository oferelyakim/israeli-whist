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
  PartyMode,
  PartyRoom,
  Phase,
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
  modeOf,
  roundKey,
  settingOf,
  turnKey,
} from '../types';
import { sameTitle } from './normalize';
import type { Rng } from './common';
import {
  beginScores,
  connectedPlayers,
  finished,
  isConnected,
  lobbyGame,
  nextGame,
  pickFresh,
  playersByJoin,
  scoreUpdates,
  shuffle,
} from './common';
import { beginAnswer, stepQuips } from './quips-engine';
import { beginSpyRound, stepSpy } from './spy-engine';

export type { Rng } from './common';
export { connectedPlayers, lobbyGame, playersByJoin } from './common';

/** Quick Wits and Odd One Out need voters who are not involved, so three. */
const MIN_PLAYERS_BY_MODE: Record<PartyMode, number> = { sketch: 2, quips: 3, spy: 3 };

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

/** Players this round who have not handed in a drawing yet, connected or not. */
export function missingDrawings(room: PartyRoom): string[] {
  const drawings = room.drawings?.[roundKey(room.game.round)] ?? {};
  return (room.game.roundPlayers ?? []).filter((uid) => !drawings[uid]);
}

// ─── Phase starts ──────────────────────────────────────────────────────────

function beginDraw(room: PartyRoom, game: GameState, round: number, now: number, rng: Rng): RoomUpdates {
  const players = connectedPlayers(room);
  const { picked, used } = pickFresh(PROMPTS, game.usedPrompts ?? [], players.length, rng);

  // One object, not per-uid paths: a multi-path update may not touch both
  // `secret` and `secret/{uid}`, and this also drops last round's prompts.
  const secret: Record<string, { promptId: string; round: number }> = {};
  players.forEach((uid, i) => {
    secret[uid] = { promptId: picked[i].id, round };
  });
  const updates: RoomUpdates = { secret };

  updates.game = nextGame(game, {
    phase: 'DRAW',
    round,
    deadline: now + settingOf(room.settings, 'drawSeconds') * 1000,
    paused: false,
    pausedRemaining: 0,
    roundPlayers: players,
    turnOrder: undefined,
    turnIndex: 0,
    options: undefined,
    truthFinders: undefined,
    reveal: undefined,
    usedPrompts: used,
  });
  return updates;
}

function beginFake(room: PartyRoom, game: GameState, turnOrder: string[], turnIndex: number, now: number): RoomUpdates {
  return {
    game: nextGame(game, {
      phase: 'FAKE',
      turnOrder,
      turnIndex,
      deadline: now + settingOf(room.settings, 'fakeSeconds') * 1000,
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
  const updates: RoomUpdates = scoreUpdates(room, reveal.deltas);
  updates.game = nextGame(game, { phase: 'REVEAL', deadline: now + REVEAL_MS, reveal });
  return updates;
}

// ─── The tick ──────────────────────────────────────────────────────────────

/** Advance the game if the current phase is finished. Returns null when there is nothing to do. */
export function step(room: PartyRoom, now: number, rng: Rng): RoomUpdates | null {
  const game = room.game;
  if (game.paused || game.phase === 'LOBBY' || game.phase === 'FINAL') return null;
  if (game.phase === 'SCORES') return afterScores(room, now, rng);
  switch (modeOf(room)) {
    case 'quips': return stepQuips(room, now);
    case 'spy': return stepSpy(room, now);
    default: return stepSketch(room, now, rng);
  }
}

function stepSketch(room: PartyRoom, now: number, rng: Rng): RoomUpdates | null {
  const game = room.game;
  switch (game.phase) {
    default:
      return null;

    case 'DRAW': {
      // Nobody sees any drawing until EVERY player has handed one in. When the
      // clock runs out the phones hand in whatever is on the pad; a phone that
      // is asleep or gone is waited for until the host presses Skip.
      const drawings = room.drawings?.[roundKey(game.round)] ?? {};
      const players = game.roundPlayers ?? [];
      if (missingDrawings(room).length > 0 && !game.forceAdvance) return null;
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
      if (waiting.length > 0 && !finished(game, now, GRACE_MS)) return null;

      const { options, truthFinders } = buildOptions(room, game, rng);
      // Nothing to choose between (nobody bluffed): wait for the host to reveal.
      if (options.length < 2) {
        return { game: nextGame(game, { phase: 'READY_REVEAL', options, truthFinders, deadline: 0 }) };
      }
      return {
        game: nextGame(game, {
          phase: 'VOTE',
          options,
          truthFinders,
          deadline: now + settingOf(room.settings, 'voteSeconds') * 1000,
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
      if (waiting.length > 0 && !finished(game, now, GRACE_MS)) return null;
      return { game: nextGame(game, { phase: 'READY_REVEAL', deadline: 0 }) };
    }

    case 'READY_REVEAL':
      // Only the host's Reveal button moves on from here.
      return game.forceAdvance ? beginReveal(room, game, now) : null;

    case 'REVEAL': {
      if (!finished(game, now, 0)) return null;
      const order = game.turnOrder ?? [];
      if (game.turnIndex + 1 < order.length) return beginFake(room, game, order, game.turnIndex + 1, now);
      return beginScores(game, now);
    }

    case 'SCORES':
      return afterScores(room, now, rng);
  }
}

// ─── Host commands ─────────────────────────────────────────────────────────

export function minPlayers(room: Pick<PartyRoom, 'mode'>): number {
  return MIN_PLAYERS_BY_MODE[modeOf(room)];
}

/** Everything a game writes during play: cleared when a game starts or the room goes back to the lobby. */
const PLAY_DATA: RoomUpdates = {
  secret: null,
  drawings: null,
  fakes: null,
  votes: null,
  realTitles: null,
  answers: null,
  clues: null,
};

/**
 * Start (or restart) a game of the room's current mode: scores back to zero,
 * round 1 begins. `history` is the host device's record of prompts it has
 * already dealt in earlier rooms, so a fresh room does not repeat them.
 */
export function startGame(room: PartyRoom, now: number, rng: Rng, history: readonly string[] = []): RoomUpdates | null {
  if (room.game.phase !== 'LOBBY' && room.game.phase !== 'FINAL') return null;
  if (connectedPlayers(room).length < minPlayers(room)) return null;
  const updates: RoomUpdates = { ...PLAY_DATA };
  for (const uid of playersByJoin(room)) updates[`players/${uid}/score`] = 0;
  const usedPrompts = [...new Set([...(room.game.usedPrompts ?? []), ...history])];
  const fresh = { ...lobbyGame(room.game.version), usedPrompts };
  const begin =
    modeOf(room) === 'quips' ? beginAnswer(room, fresh, 1, now, rng)
    : modeOf(room) === 'spy' ? beginSpyRound(room, fresh, 1, now, rng)
    : beginDraw(room, fresh, 1, now, rng);
  // A begin's own `secret` replaces PLAY_DATA's null (same key, so no overlap).
  return { ...updates, ...begin };
}

/** Switch the room to another game. Lobby or final screen only. */
export function setMode(room: PartyRoom, mode: PartyMode): RoomUpdates | null {
  if (room.game.phase !== 'LOBBY' && room.game.phase !== 'FINAL') return null;
  if (modeOf(room) === mode) return null;
  return { mode, ...backToLobby(room) };
}

/** Next round of whichever game is running (called from SCORES). */
function beginRound(room: PartyRoom, game: GameState, round: number, now: number, rng: Rng): RoomUpdates {
  if (modeOf(room) === 'quips') return beginAnswer(room, game, round, now, rng);
  if (modeOf(room) === 'spy') return beginSpyRound(room, game, round, now, rng);
  return beginDraw(room, game, round, now, rng);
}

/** SCORES -> next round or FINAL. Shared by all three games. */
export function afterScores(room: PartyRoom, now: number, rng: Rng): RoomUpdates | null {
  const game = room.game;
  if (!finished(game, now, 0)) return null;
  if (game.round < room.settings.rounds) return beginRound(room, game, game.round + 1, now, rng);
  return { game: nextGame(game, { phase: 'FINAL', deadline: 0 }) };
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

/**
 * End the current phase now, whoever is still missing (the next tick moves on).
 * In DRAW this is "continue without them"; in READY_REVEAL it is the Reveal button.
 */
export function skipPhase(room: PartyRoom): RoomUpdates | null {
  const game = room.game;
  if (game.phase === 'LOBBY' || game.phase === 'FINAL') return null;
  return {
    game: nextGame(game, { paused: false, pausedRemaining: 0, forceAdvance: true }),
  };
}

/** The host's Reveal button. */
export function revealNow(room: PartyRoom): RoomUpdates | null {
  if (room.game.phase !== 'READY_REVEAL') return null;
  return skipPhase(room);
}

export function endGame(room: PartyRoom): RoomUpdates | null {
  if (room.game.phase === 'LOBBY' || room.game.phase === 'FINAL') return null;
  return { game: nextGame(room.game, { phase: 'FINAL', deadline: 0, paused: false, pausedRemaining: 0 }) };
}

export function backToLobby(room: PartyRoom): RoomUpdates {
  return {
    ...PLAY_DATA,
    game: { ...lobbyGame(room.game.version + 1), ...(room.game.usedPrompts ? { usedPrompts: room.game.usedPrompts } : {}) },
  };
}

/** Full length of the current phase's clock in seconds, for progress rings. 0 when untimed. */
export function phaseTotalSeconds(room: PartyRoom): number {
  const s = room.settings;
  switch (room.game.phase) {
    case 'DRAW': return settingOf(s, 'drawSeconds');
    case 'FAKE': return settingOf(s, 'fakeSeconds');
    case 'ANSWER': return settingOf(s, 'answerSeconds');
    case 'CLUE': return settingOf(s, 'clueSeconds');
    case 'VOTE': return settingOf(s, 'voteSeconds');
    case 'REVEAL': return REVEAL_MS / 1000;
    case 'SCORES': return SCORES_MS / 1000;
    default: return 0;
  }
}

/** Index into the mode's step list (see FLOW_STEPS in components/Flow), or -1 outside a turn. */
export function flowStep(mode: PartyMode, phase: Phase): number {
  const order: Record<PartyMode, Phase[][]> = {
    sketch: [['DRAW'], ['FAKE'], ['VOTE'], ['READY_REVEAL', 'REVEAL']],
    quips: [['ANSWER'], ['VOTE'], ['READY_REVEAL', 'REVEAL']],
    spy: [['CLUE'], ['VOTE'], ['READY_REVEAL', 'REVEAL']],
  };
  return order[mode].findIndex((phases) => phases.includes(phase));
}
