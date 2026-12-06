/**
 * Firebase plumbing for Sketch Bluff. Reuses the app's Firebase project,
 * anonymous auth and Realtime DB (`src/multiplayer/firebase-config.ts`), but
 * keeps its rooms under `party/` so the seat-based card-game rooms are untouched.
 *
 * Anonymous auth persists per browser, so the Firebase uid IS the player id:
 * a phone that reloads or drops off wifi signs back in as the same uid and
 * finds its name, language and score still under `players/{uid}`.
 */
import { get, onDisconnect, onValue, ref, set, update } from 'firebase/database';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { getDb, initFirebase, signInAnon, usingEmulators } from '../../../multiplayer/firebase-config';
import { PARTY_SESSION_KEY } from '../entry';
import { lobbyGame } from '../engine/host-engine';
import { tidyTitle } from '../engine/normalize';
import type { Answer, BilingualText, Drawing, Fake, PartyLang, PartyPlayer, PartyRoom, RoomUpdates } from '../types';
import { DEFAULT_SETTINGS } from '../types';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I/O, easy to read off a TV
const CODE_LENGTH = 4;
const SESSION_KEY = PARTY_SESSION_KEY;

export type PartyRole = 'host' | 'player';

export interface PartySession {
  code: string;
  role: PartyRole;
}

// ─── Session (rejoin after reload) ─────────────────────────────────────────

export function saveSession(session: PartySession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* storage unavailable: rejoin by typing the code again */
  }
}

export function loadSession(): PartySession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PartySession>;
    if (typeof parsed.code !== 'string' || (parsed.role !== 'host' && parsed.role !== 'player')) return null;
    return { code: parsed.code, role: parsed.role };
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export function normaliseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
}

export function joinUrl(code: string): string {
  return `${window.location.origin}/?party=${code}`;
}

// ─── Rooms ─────────────────────────────────────────────────────────────────

function roomRef(code: string, path = '') {
  return ref(getDb(), `party/${code}${path ? `/${path}` : ''}`);
}

function randomCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

export async function createParty(): Promise<{ code: string; uid: string }> {
  const uid = await signInAnon();
  for (let attempt = 0; attempt < 20; attempt++) {
    const code = randomCode();
    const existing = await get(roomRef(code));
    if (existing.exists()) continue;
    const room: PartyRoom = {
      hostUid: uid,
      createdAt: Date.now(),
      settings: DEFAULT_SETTINGS,
      game: lobbyGame(),
    };
    await set(roomRef(code), room);
    return { code, uid };
  }
  throw new Error('Could not find a free room code');
}

/** Host reconnect: returns the uid if this browser still owns the room. */
export async function reclaimParty(code: string): Promise<string | null> {
  const uid = await signInAnon();
  const snap = await get(roomRef(code, 'hostUid'));
  return snap.val() === uid ? uid : null;
}

export class PartyNotFoundError extends Error {
  constructor(code: string) {
    super(`Room ${code} not found`);
    this.name = 'PartyNotFoundError';
  }
}

/** Join, or rejoin as the same player if this browser has been here before. */
export async function joinParty(code: string, name: string, lang: PartyLang, avatar?: string): Promise<string> {
  const uid = await signInAnon();
  const exists = await get(roomRef(code, 'hostUid'));
  if (!exists.exists()) throw new PartyNotFoundError(code);

  const playerSnap = await get(roomRef(code, `players/${uid}`));
  if (playerSnap.exists()) {
    await update(roomRef(code, `players/${uid}`), { name, lang, connected: true, ...(avatar ? { avatar } : {}) });
  } else {
    const player: PartyPlayer = { name, lang, score: 0, connected: true, joinedAt: Date.now(), ...(avatar ? { avatar } : {}) };
    await set(roomRef(code, `players/${uid}`), player);
  }
  return uid;
}

/** The stored player record for this browser, if it has joined this room before. */
export async function findMyPlayer(code: string): Promise<{ uid: string; player: PartyPlayer } | null> {
  const uid = await signInAnon();
  const snap = await get(roomRef(code, `players/${uid}`));
  return snap.exists() ? { uid, player: snap.val() as PartyPlayer } : null;
}

/**
 * Keep `players/{uid}/connected` true while this tab is online. Re-arms the
 * onDisconnect hook on every reconnect, which is what makes a dropped phone
 * show as back without anyone touching it.
 */
export function watchPresence(code: string, uid: string): () => void {
  const connectedRef = roomRef(code, `players/${uid}/connected`);
  return onValue(ref(getDb(), '.info/connected'), (snap) => {
    if (snap.val() !== true) return;
    // Only mark a player that still exists: writing `connected` into a closed
    // room would resurrect it as a nameless stub.
    get(roomRef(code, `players/${uid}/name`))
      .then(async (name) => {
        if (!name.exists()) return;
        await onDisconnect(connectedRef).set(false);
        await set(connectedRef, true);
      })
      .catch((e: unknown) => console.error('presence', e));
  });
}

export function subscribeParty(code: string, onRoom: (room: PartyRoom | null) => void): () => void {
  initFirebase();
  return onValue(roomRef(code), (snap) => onRoom(snap.exists() ? (snap.val() as PartyRoom) : null));
}

/** Server clock offset, so every device counts down to the same deadline. */
export function watchServerOffset(onOffset: (ms: number) => void): () => void {
  initFirebase();
  return onValue(ref(getDb(), '.info/serverTimeOffset'), (snap) => onOffset(Number(snap.val()) || 0));
}

export async function applyUpdates(code: string, updates: RoomUpdates): Promise<void> {
  await update(roomRef(code), updates);
}

export async function closeParty(code: string): Promise<void> {
  await set(roomRef(code), null);
}

export async function leaveParty(code: string, uid: string): Promise<void> {
  await onDisconnect(roomRef(code, `players/${uid}/connected`)).cancel();
  await set(roomRef(code, `players/${uid}/connected`), false);
}

// ─── Player submissions ────────────────────────────────────────────────────

export async function submitDrawing(code: string, round: number, uid: string, drawing: Drawing): Promise<void> {
  await set(roomRef(code, `drawings/r${round}/${uid}`), drawing);
}

export async function submitFake(code: string, tk: string, uid: string, fake: Fake): Promise<void> {
  await set(roomRef(code, `fakes/${tk}/${uid}`), fake);
}

export async function submitVote(code: string, tk: string, uid: string, optionId: string): Promise<void> {
  await set(roomRef(code, `votes/${tk}/${uid}`), optionId);
}

export async function submitAnswer(code: string, round: number, uid: string, index: number, answer: Answer): Promise<void> {
  await set(roomRef(code, `answers/r${round}/${uid}/${index}`), answer);
}

export async function submitClue(code: string, ck: string, uid: string, clue: Answer): Promise<void> {
  await set(roomRef(code, `clues/${ck}/${uid}`), clue);
}

// ─── Translation (Cloud Function) ──────────────────────────────────────────

const TRANSLATE_TIMEOUT_MS = 15000;
let functionsEmulatorConnected = false;

function partyFunctions() {
  const { app } = initFirebase();
  const functions = getFunctions(app);
  if (usingEmulators() && !functionsEmulatorConnected) {
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    functionsEmulatorConnected = true;
  }
  return functions;
}

export interface TranslateResult extends BilingualText {
  translated: boolean;
}

/**
 * Rewrite a title into both languages through the `partyTranslate` Cloud
 * Function. Never throws: if the function is missing, slow or failing, the
 * original text is used for both languages so the game keeps moving.
 */
export type TranslateKind = 'title' | 'answer' | 'clue';

export async function translateTitle(
  text: string,
  lang: PartyLang,
  kind: TranslateKind = 'title',
  context?: string
): Promise<TranslateResult> {
  const tidy = tidyTitle(text);
  try {
    const call = httpsCallable<
      { text: string; lang: PartyLang; kind: TranslateKind; context?: string },
      BilingualText
    >(partyFunctions(), 'partyTranslate', { timeout: TRANSLATE_TIMEOUT_MS });
    const result = await call({ text: tidy, lang, kind, ...(context ? { context } : {}) });
    const en = tidyTitle(result.data.en ?? '');
    const he = tidyTitle(result.data.he ?? '');
    if (!en || !he) throw new Error('empty translation');
    return { en, he, translated: true };
  } catch (e) {
    console.warn('partyTranslate failed, using the original text', e);
    return { en: tidy, he: tidy, translated: false };
  }
}

// ─── Dealt-item history (this host device) ─────────────────────────────────

const HISTORY_KEY = 'party-dealt-history';
const HISTORY_CAP = 600;

/**
 * Prompt / word-pair ids this device has already dealt as a host, across
 * rooms. Fed into `startGame`, so a brand-new room does not open on the
 * prompts the family saw last time. Per device: a different laptop starts
 * from a clean slate (picks are still random, just not history-aware).
 */
export function loadDealtHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveDealtHistory(ids: readonly string[]): void {
  try {
    // Newest last; keep the tail so the oldest fall off first.
    const merged = [...new Set([...loadDealtHistory().filter((id) => !ids.includes(id)), ...ids])];
    localStorage.setItem(HISTORY_KEY, JSON.stringify(merged.slice(-HISTORY_CAP)));
  } catch {
    /* storage unavailable: picks stay random, just not history-aware */
  }
}
