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
}

export const DEFAULT_SETTINGS: PartySettings = {
  rounds: 2,
  drawSeconds: 90,
  fakeSeconds: 45,
  voteSeconds: 30,
};

export const SETTING_CHOICES = {
  rounds: [1, 2, 3, 4, 5],
  drawSeconds: [60, 90, 120],
  fakeSeconds: [30, 45, 60],
  voteSeconds: [20, 30, 45],
} as const satisfies Record<keyof PartySettings, readonly number[]>;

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
export type Phase = 'LOBBY' | 'DRAW' | 'FAKE' | 'VOTE' | 'READY_REVEAL' | 'REVEAL' | 'SCORES' | 'FINAL';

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

export interface RevealResult {
  /** optionId -> uids who voted for it */
  votesByOption: Record<string, string[]>;
  /** uid -> points gained this turn */
  deltas: Record<string, number>;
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
  usedPrompts?: string[];
}

export interface SecretPrompt {
  promptId: string;
  round: number;
}

export interface PartyRoom {
  hostUid: string;
  createdAt: number;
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

export function roundKey(round: number): string {
  return `r${round}`;
}

export function turnKey(round: number, artistUid: string): string {
  return `r${round}_${artistUid}`;
}
