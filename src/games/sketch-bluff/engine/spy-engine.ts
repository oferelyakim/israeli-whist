/**
 * Odd One Out: everyone gets the same secret word except one player, who gets
 * a similar one (beach / pool) and does not know they are the odd one out.
 * Everyone types a one-word clue, twice round, the clues go up on the TV in
 * both languages, and then everyone votes on who had the different word.
 *
 * Phases per round: CLUE (x SPY_CLUE_LAPS) -> VOTE -> READY_REVEAL -> REVEAL -> SCORES.
 */
import { SPY_PAIRS, spyPairById } from '../data/spy-pairs';
import type { BilingualText, GameState, PartyRoom, RevealResult, RoomUpdates } from '../types';
import {
  GRACE_MS,
  REVEAL_MS,
  SCORE_SPY_CATCH,
  SCORE_SPY_ESCAPE,
  SPY_CLUE_LAPS,
  clueKey,
  settingOf,
  spyVoteKey,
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
} from './common';

/** The word a player was dealt this round, in both languages. */
export function spyWordFor(room: PartyRoom, uid: string): BilingualText | null {
  const secret = room.secret?.[uid];
  if (!secret || secret.round !== room.game.round || secret.side === undefined) return null;
  const pair = spyPairById(secret.promptId);
  return pair ? pair.words[secret.side] : null;
}

/** Both words of this round's pair: [everyone else's, the odd one out's]. */
export function spyWords(game: GameState): { common: BilingualText; odd: BilingualText } | null {
  const pair = game.spyPair ? spyPairById(game.spyPair.pairId) : undefined;
  if (!pair || !game.spyPair) return null;
  const side = game.spyPair.spySide;
  return { common: pair.words[side === 0 ? 1 : 0], odd: pair.words[side] };
}

export function beginSpyRound(room: PartyRoom, game: GameState, round: number, now: number, rng: Rng): RoomUpdates {
  const players = connectedPlayers(room);
  const { picked, used } = pickFresh(SPY_PAIRS, game.usedPrompts ?? [], 1, rng);
  const pair = picked[0];
  const spyUid = players[Math.floor(rng() * players.length)];
  const spySide: 0 | 1 = rng() < 0.5 ? 0 : 1;
  const otherSide: 0 | 1 = spySide === 0 ? 1 : 0;

  // One object, not per-uid paths (no overlapping update paths).
  const secret: Record<string, { promptId: string; round: number; side: 0 | 1 }> = {};
  for (const uid of players) secret[uid] = { promptId: pair.id, round, side: uid === spyUid ? spySide : otherSide };

  return {
    secret,
    game: nextGame(game, {
      ...CLEAR_TURN,
      phase: 'CLUE',
      round,
      clueRound: 1,
      deadline: now + settingOf(room.settings, 'clueSeconds') * 1000,
      paused: false,
      pausedRemaining: 0,
      roundPlayers: players,
      spyUid,
      spyPair: { pairId: pair.id, spySide },
      turnIndex: 0,
      usedPrompts: used,
    }),
  };
}

/** Votes counted for the reveal: one per player, for someone else in the round. */
export function computeSpyReveal(room: PartyRoom, game: GameState): RevealResult {
  const votesByOption: Record<string, string[]> = {};
  const deltas: Record<string, number> = {};
  const players = new Set(game.roundPlayers ?? []);
  for (const [voter, suspect] of Object.entries(room.votes?.[spyVoteKey(game.round)] ?? {})) {
    if (!players.has(voter) || !players.has(suspect) || voter === suspect) continue;
    votesByOption[suspect] = [...(votesByOption[suspect] ?? []), voter];
    if (suspect === game.spyUid) addPoints(deltas, voter, SCORE_SPY_CATCH);
  }
  if (game.spyUid && !spyCaught(votesByOption, game.spyUid)) addPoints(deltas, game.spyUid, SCORE_SPY_ESCAPE);
  return { votesByOption, deltas };
}

/** Caught = the odd one out got more votes than anyone else (a tie lets them slip away). */
export function spyCaught(votesByOption: Record<string, string[]>, spyUid: string): boolean {
  const spyVotes = votesByOption[spyUid]?.length ?? 0;
  if (spyVotes === 0) return false;
  return Object.entries(votesByOption).every(([uid, voters]) => uid === spyUid || voters.length < spyVotes);
}

export function stepSpy(room: PartyRoom, now: number): RoomUpdates | null {
  const game = room.game;
  switch (game.phase) {
    case 'CLUE': {
      const lap = game.clueRound ?? 1;
      const clues = room.clues?.[clueKey(game.round, lap)] ?? {};
      const waiting = (game.roundPlayers ?? []).filter((uid) => isConnected(room, uid) && !clues[uid]);
      if (waiting.length > 0 && !finished(game, now, GRACE_MS)) return null;
      if (lap < SPY_CLUE_LAPS) {
        return {
          game: nextGame(game, {
            clueRound: lap + 1,
            deadline: now + settingOf(room.settings, 'clueSeconds') * 1000,
          }),
        };
      }
      return {
        game: nextGame(game, { phase: 'VOTE', deadline: now + settingOf(room.settings, 'voteSeconds') * 1000 }),
      };
    }

    case 'VOTE': {
      const votes = room.votes?.[spyVoteKey(game.round)] ?? {};
      const waiting = (game.roundPlayers ?? []).filter((uid) => isConnected(room, uid) && !votes[uid]);
      if (waiting.length > 0 && !finished(game, now, GRACE_MS)) return null;
      return { game: nextGame(game, { phase: 'READY_REVEAL', deadline: 0 }) };
    }

    case 'READY_REVEAL': {
      if (!game.forceAdvance) return null;
      const reveal = computeSpyReveal(room, game);
      return {
        ...scoreUpdates(room, reveal.deltas),
        game: nextGame(game, { phase: 'REVEAL', deadline: now + REVEAL_MS, reveal }),
      };
    }

    case 'REVEAL':
      if (!finished(game, now, 0)) return null;
      return beginScores(game, now);

    default:
      return null;
  }
}
