/**
 * Quick Wits: every player answers two funny prompts on their phone; then
 * each prompt goes up on the TV with its two answers, anonymously, and
 * everyone else votes for the one they like more.
 *
 * Phases per round: ANSWER -> (per matchup: VOTE -> READY_REVEAL -> REVEAL) -> SCORES.
 * Each prompt goes to exactly two players and each player gets exactly two
 * prompts: with players p0..pN-1 shuffled, matchup i is prompt i answered by
 * p[i] and p[i+1].
 */
import { QUIP_PROMPTS } from '../data/quips';
import type { Answer, GameState, PartyRoom, QuipMatch, RevealResult, RoomUpdates } from '../types';
import {
  GRACE_MS,
  REVEAL_MS,
  SCORE_QUIP_FORFEIT,
  SCORE_QUIP_SWEEP,
  SCORE_QUIP_VOTE,
  quipKey,
  roundKey,
  settingOf,
} from '../types';
import type { Rng } from './common';
import {
  CLEAR_TURN,
  addPoints,
  beginScores,
  connectedPlayers,
  finished,
  isConnected,
  nextGame,
  pickFresh,
  scoreUpdates,
  shuffle,
} from './common';

/** The matchup on screen, if any. */
export function currentMatch(game: GameState): QuipMatch | null {
  return game.matchups?.[game.turnIndex] ?? null;
}

/** A player's answer to one matchup, or null. */
export function answerFor(room: PartyRoom, round: number, uid: string, index: number): Answer | null {
  return room.answers?.[roundKey(round)]?.[uid]?.[String(index)] ?? null;
}

/** The matchup indexes a player has to answer this round, in order. */
export function myMatchups(game: GameState, uid: string): number[] {
  return (game.matchups ?? []).flatMap((m, i) => (m.a === uid || m.b === uid ? [i] : []));
}

/** True once a player has answered every prompt they were given this round. */
export function answeredAll(room: PartyRoom, uid: string): boolean {
  const game = room.game;
  return myMatchups(game, uid).every((i) => answerFor(room, game.round, uid, i));
}

export function beginAnswer(room: PartyRoom, game: GameState, round: number, now: number, rng: Rng): RoomUpdates {
  const players = shuffle(connectedPlayers(room), rng);
  const { picked, used } = pickFresh(QUIP_PROMPTS, game.usedPrompts ?? [], players.length, rng);
  const matchups: QuipMatch[] = players.map((uid, i) => ({
    promptId: picked[i].id,
    a: uid,
    b: players[(i + 1) % players.length],
  }));
  return {
    game: nextGame(game, {
      ...CLEAR_TURN,
      phase: 'ANSWER',
      round,
      deadline: now + settingOf(room.settings, 'answerSeconds') * 1000,
      paused: false,
      pausedRemaining: 0,
      roundPlayers: players,
      matchups,
      turnIndex: 0,
      usedPrompts: used,
    }),
  };
}

/** Voters for a matchup: everyone in the round except its two authors. */
export function quipVoters(game: GameState, match: QuipMatch): string[] {
  return (game.roundPlayers ?? []).filter((uid) => uid !== match.a && uid !== match.b);
}

export function computeQuipReveal(room: PartyRoom, game: GameState): RevealResult {
  const match = currentMatch(game);
  const votesByOption: Record<string, string[]> = { a: [], b: [] };
  const deltas: Record<string, number> = {};
  if (!match) return { votesByOption, deltas };

  const hasA = answerFor(room, game.round, match.a, game.turnIndex) !== null;
  const hasB = answerFor(room, game.round, match.b, game.turnIndex) !== null;
  if (hasA !== hasB) {
    // One of them never answered: the other wins it outright.
    addPoints(deltas, hasA ? match.a : match.b, SCORE_QUIP_FORFEIT);
    return { votesByOption, deltas };
  }

  const votes = room.votes?.[quipKey(game.round, game.turnIndex)] ?? {};
  for (const voter of quipVoters(game, match)) {
    const side = votes[voter];
    if (side === 'a' || side === 'b') votesByOption[side].push(voter);
  }
  addPoints(deltas, match.a, votesByOption.a.length * SCORE_QUIP_VOTE);
  addPoints(deltas, match.b, votesByOption.b.length * SCORE_QUIP_VOTE);
  const total = votesByOption.a.length + votesByOption.b.length;
  if (total >= 2) {
    if (votesByOption.a.length === total) addPoints(deltas, match.a, SCORE_QUIP_SWEEP);
    if (votesByOption.b.length === total) addPoints(deltas, match.b, SCORE_QUIP_SWEEP);
  }
  return { votesByOption, deltas };
}

/** Show matchup `index`, skipping any that nobody answered. */
function beginMatch(room: PartyRoom, game: GameState, index: number, now: number): RoomUpdates {
  const matchups = game.matchups ?? [];
  for (let i = index; i < matchups.length; i++) {
    const m = matchups[i];
    const hasA = answerFor(room, game.round, m.a, i) !== null;
    const hasB = answerFor(room, game.round, m.b, i) !== null;
    if (!hasA && !hasB) continue;
    if (hasA && hasB) {
      return {
        game: nextGame(game, {
          ...CLEAR_TURN,
          phase: 'VOTE',
          turnIndex: i,
          deadline: now + settingOf(room.settings, 'voteSeconds') * 1000,
        }),
      };
    }
    // Only one answer: nothing to vote on, go straight to the host's reveal.
    return { game: nextGame(game, { ...CLEAR_TURN, phase: 'READY_REVEAL', turnIndex: i, deadline: 0 }) };
  }
  return beginScores(game, now);
}

export function stepQuips(room: PartyRoom, now: number): RoomUpdates | null {
  const game = room.game;
  switch (game.phase) {
    case 'ANSWER': {
      const waiting = (game.roundPlayers ?? []).filter((uid) => isConnected(room, uid) && !answeredAll(room, uid));
      if (waiting.length > 0 && !finished(game, now, GRACE_MS)) return null;
      return beginMatch(room, game, 0, now);
    }

    case 'VOTE': {
      const match = currentMatch(game);
      if (!match) return beginScores(game, now);
      const votes = room.votes?.[quipKey(game.round, game.turnIndex)] ?? {};
      const waiting = quipVoters(game, match).filter((uid) => isConnected(room, uid) && !votes[uid]);
      if (waiting.length > 0 && !finished(game, now, GRACE_MS)) return null;
      return { game: nextGame(game, { phase: 'READY_REVEAL', deadline: 0 }) };
    }

    case 'READY_REVEAL': {
      if (!game.forceAdvance) return null;
      const reveal = computeQuipReveal(room, game);
      return {
        ...scoreUpdates(room, reveal.deltas),
        game: nextGame(game, { phase: 'REVEAL', deadline: now + REVEAL_MS, reveal }),
      };
    }

    case 'REVEAL':
      if (!finished(game, now, 0)) return null;
      return beginMatch(room, game, game.turnIndex + 1, now);

    default:
      return null;
  }
}
