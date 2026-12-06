/**
 * Sketch Bluff — a family drawing-and-bluffing party game.
 *
 * One device (laptop on the TV) is the HOST: it shows the room code, the
 * drawings, the votes and the timer, and it alone advances the game. Phones
 * are controllers: they draw, type fake titles and vote.
 *
 * Everything lives in Firebase Realtime DB under `party/{code}`. The host's
 * game logic is a pure function of that snapshot (`engine/host-engine.ts`),
 * so a host page that reloads picks up exactly where it was.
 */

export type PartyLang = 'en' | 'he';

/**
 * Which game the room is playing. One room, three games: the phones stay
 * joined while the host switches between them in the lobby.
 *   sketch: Sketch Bluff (draw, bluff the title, find the real one)
 *   quips:  Quick Wits (answer funny prompts, head-to-head votes)
 *   spy:    Odd One Out (everyone has a word, one player's is slightly different)
 */
export type PartyMode = 'sketch' | 'quips' | 'spy';
export const PARTY_MODES: readonly PartyMode[] = ['sketch', 'quips', 'spy'];

/** A title shown in both languages so the language never gives a bluff away. */
export interface BilingualText {
  en: string;
  he: string;
}

export interface PartySettings {
  rounds: number;
  drawSeconds: number;
  fakeSeconds: number;
  voteSeconds: number;
  /** Quick Wits: time to answer both prompts. Optional: rooms made before it existed lack it. */
  answerSeconds?: number;
  /** Odd One Out: time to type one clue. */
  clueSeconds?: number;
}

export type SettingKey = keyof PartySettings;

export const DEFAULT_SETTINGS: Required<PartySettings> = {
  rounds: 2,
  drawSeconds: 90,
  fakeSeconds: 45,
  voteSeconds: 30,
  answerSeconds: 90,
  clueSeconds: 30,
};

/** A setting's value, falling back to the default for rooms that predate it. */
export function settingOf(settings: PartySettings, key: SettingKey): number {
  return settings[key] ?? DEFAULT_SETTINGS[key];
}

export const SETTING_CHOICES = {
  rounds: [1, 2, 3, 4, 5],
  drawSeconds: [60, 90, 120],
  fakeSeconds: [30, 45, 60],
  voteSeconds: [20, 30, 45],
  answerSeconds: [60, 90, 120],
  clueSeconds: [20, 30, 45],
} as const satisfies Record<SettingKey, readonly number[]>;

/** Which settings the lobby shows for each game. */
export const MODE_SETTINGS: Record<PartyMode, readonly SettingKey[]> = {
  sketch: ['rounds', 'drawSeconds', 'fakeSeconds', 'voteSeconds'],
  quips: ['rounds', 'answerSeconds', 'voteSeconds'],
  spy: ['rounds', 'clueSeconds', 'voteSeconds'],
};

/** Player icons. Common animals and objects only: rarer emoji fall back to blank boxes on some phones. */
export const AVATARS = [
  '🐶', '🐱', '🦊', '🐼', '🐸', '🐵', '🦁', '🐯', '🐨', '🐷', '🐙', '🦄',
  '🐢', '🐧', '🦉', '🐝', '🐳', '🦒', '🐰', '🐮', '🍕', '🌵', '🚀', '🎸',
] as const;

export interface PartyPlayer {
  name: string;
  /** One of AVATARS; missing on players who joined before avatars existed. */
  avatar?: string;
  lang: PartyLang;
  score: number;
  connected: boolean;
  joinedAt: number;
}

/**
 * READY_REVEAL: every vote is in (or time ran out) and the game waits for the
 * host to press Reveal, so the room can build up to it together.
 */
export type Phase =
  | 'LOBBY'
  | 'DRAW' // sketch
  | 'FAKE' // sketch
  | 'ANSWER' // quips
  | 'CLUE' // spy
  | 'VOTE'
  | 'READY_REVEAL'
  | 'REVEAL'
  | 'SCORES'
  | 'FINAL';

/** One pen stroke. Points are a flat [x0, y0, x1, y1, ...] list on a 0..1000 square. */
export interface Stroke {
  c: number; // index into PEN_COLOURS
  w: number; // index into PEN_WIDTHS
  p: number[];
}

export interface Drawing {
  strokes?: Stroke[]; // RTDB drops empty arrays, so a blank drawing has none
  at: number;
}

/** A fake title, already in both languages (translated by the Cloud Function). */
export interface Fake extends BilingualText {
  original: string;
  at: number;
}

/** One choice on the voting screen. `authors` is empty for the real title. */
export interface VoteOption extends BilingualText {
  id: string;
  authors?: string[];
  isTruth: boolean;
}

/** A typed answer or clue, already in both languages. */
export interface Answer extends BilingualText {
  original: string;
  at: number;
}

/** Quick Wits: one prompt answered by two players, voted on head to head. */
export interface QuipMatch {
  promptId: string;
  a: string;
  b: string;
}

/**
 * Both maps are optional because RTDB drops empty objects and arrays: an
 * option nobody voted for, or a turn where nobody scored, comes back missing,
 * not empty. Read them with `?.` and `?? []`.
 */
export interface RevealResult {
  /** optionId -> uids who voted for it */
  votesByOption?: Record<string, string[]>;
  /** uid -> points gained this turn */
  deltas?: Record<string, number>;
}

export interface GameState {
  phase: Phase;
  round: number;
  /** Server-clock ms when the current phase times out; 0 when it has none. */
  deadline: number;
  paused: boolean;
  /** ms left on the clock when paused. */
  pausedRemaining: number;
  /** Bumped on every transition so the host never applies one twice. */
  version: number;
  /** Set by the host's Skip: end the current phase now, whoever is still missing. */
  forceAdvance?: boolean;
  /** Players taking part in this round (snapshot at DRAW start). */
  roundPlayers?: string[];
  /** Artists whose drawings are shown this round, in order. */
  turnOrder?: string[];
  turnIndex: number;
  options?: VoteOption[];
  /** Players whose fake matched the real title: they found it, so they skip the vote. */
  truthFinders?: string[];
  reveal?: RevealResult;
  /** Ids of prompts / word pairs already dealt in this room, across all three games. */
  usedPrompts?: string[];
  /** Quick Wits: this round's matchups; turnIndex walks them. */
  matchups?: QuipMatch[];
  /** Odd One Out: the player holding the odd word this round. */
  spyUid?: string;
  /** Odd One Out: the word pair this round, and which side the spy got. */
  spyPair?: { pairId: string; spySide: 0 | 1 };
  /** Odd One Out: which clue lap we are on (1-based). */
  clueRound?: number;
}

/** What one phone is privately dealt: a drawing prompt (sketch) or a word (spy, `side` of the pair). */
export interface SecretPrompt {
  promptId: string;
  round: number;
  side?: 0 | 1;
}

export interface PartyRoom {
  hostUid: string;
  createdAt: number;
  /** Missing on rooms made before there was a choice: those are Sketch Bluff. */
  mode?: PartyMode;
  settings: PartySettings;
  game: GameState;
  players?: Record<string, PartyPlayer>;
  secret?: Record<string, SecretPrompt>;
  /** `r{round}` -> uid -> drawing */
  drawings?: Record<string, Record<string, Drawing>>;
  /** turnKey -> uid -> fake */
  fakes?: Record<string, Record<string, Fake>>;
  /** turnKey -> uid -> optionId */
  votes?: Record<string, Record<string, string>>;
  /** turnKey -> real title, rewritten by the same translator as the fakes */
  realTitles?: Record<string, BilingualText>;
  /** Quick Wits: `r{round}` -> uid -> matchup index -> answer */
  answers?: Record<string, Record<string, Record<string, Answer>>>;
  /** Odd One Out: clueKey -> uid -> clue */
  clues?: Record<string, Record<string, Answer>>;
}

export function modeOf(room: Pick<PartyRoom, 'mode'>): PartyMode {
  return room.mode ?? 'sketch';
}

/** Flat multi-path update relative to `party/{code}`; null deletes. */
export type RoomUpdates = Record<string, unknown>;

/** Drawings are stored on a square of this many units, whatever the screen size. */
export const CANVAS_SIZE = 1000;

export const PEN_COLOURS = ['#1d1d1f', '#e53935', '#1e88e5', '#43a047', '#fdd835', '#fb8c00', '#8e24aa', '#ffffff'] as const;
export const PEN_WIDTHS = [6, 14, 30] as const;

export const SCORE_TRUTH = 1000; // guesser picks the real title
export const SCORE_ARTIST = 500; // artist, per guesser who found the truth
export const SCORE_FOOL = 500; // fake author, per player fooled

/** Extra time after a deadline for late phone writes to land. */
export const GRACE_MS = 2500;
export const REVEAL_MS = 15000;
export const SCORES_MS = 10000;

export const SCORE_QUIP_VOTE = 250; // per vote your answer gets
export const SCORE_QUIP_SWEEP = 500; // bonus when every voter picked you
export const SCORE_QUIP_FORFEIT = 250; // the other player never answered
export const SCORE_SPY_CATCH = 500; // per player who voted for the odd one out
export const SCORE_SPY_ESCAPE = 1000; // the odd one out was not caught
export const SPY_CLUE_LAPS = 2;
export const MAX_CLUE_LENGTH = 24;
export const MAX_ANSWER_LENGTH = 60;

export function roundKey(round: number): string {
  return `r${round}`;
}

export function turnKey(round: number, artistUid: string): string {
  return `r${round}_${artistUid}`;
}

export function quipKey(round: number, index: number): string {
  return `r${round}_m${index}`;
}

export function clueKey(round: number, lap: number): string {
  return `r${round}_c${lap}`;
}

export function spyVoteKey(round: number): string {
  return `r${round}_spy`;
}
