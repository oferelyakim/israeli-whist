/**
 * Sketch Bluff engine regression test. Plays games through the REAL host
 * engine against an in-memory copy of the room, applying each multi-path
 * update the way Firebase would.
 *
 *   ./node_modules/.bin/esbuild --bundle scripts/test-sketch-bluff.mts \
 *     --platform=node --format=esm --outfile=/tmp/test-sb.mjs \
 *     --log-level=warning && node /tmp/test-sb.mjs
 */
import {
  backToLobby,
  buildOptions,
  currentArtist,
  currentTurnKey,
  endGame,
  lobbyGame,
  pauseGame,
  resumeGame,
  revealNow,
  skipPhase,
  startGame,
  step,
} from '../src/games/sketch-bluff/engine/host-engine';
import { matchKey, sameTitle, tidyTitle } from '../src/games/sketch-bluff/engine/normalize';
import { promptById } from '../src/games/sketch-bluff/data/prompts';
import { PROMPTS } from '../src/games/sketch-bluff/data/prompts';
import type { PartyRoom, RoomUpdates } from '../src/games/sketch-bluff/types';
import {
  DEFAULT_SETTINGS,
  GRACE_MS,
  REVEAL_MS,
  SCORES_MS,
  SCORE_ARTIST,
  SCORE_FOOL,
  SCORE_TRUTH,
  roundKey,
} from '../src/games/sketch-bluff/types';
import { createRNG } from '../src/utils/random';

let failures = 0;
let checks = 0;
function check(cond: boolean, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error(`FAIL: ${msg}`);
  }
}

// ─── In-memory Firebase ────────────────────────────────────────────────────

type Tree = Record<string, unknown>;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Firebase forbids an update touching both a path and its ancestor. */
function assertNoOverlap(updates: RoomUpdates) {
  const keys = Object.keys(updates);
  for (const a of keys) for (const b of keys) {
    if (a !== b && b.startsWith(`${a}/`)) throw new Error(`overlapping update paths: ${a} and ${b}`);
  }
}

function setPath(tree: Tree, path: string, value: unknown) {
  const parts = path.split('/');
  let node = tree;
  for (const part of parts.slice(0, -1)) {
    if (typeof node[part] !== 'object' || node[part] === null) node[part] = {};
    node = node[part] as Tree;
  }
  const last = parts[parts.length - 1];
  if (value === null) delete node[last];
  else node[last] = clone(value);
}

function apply(room: PartyRoom, updates: RoomUpdates | null): PartyRoom {
  if (!updates) return room;
  assertNoOverlap(updates);
  const json = JSON.stringify(updates);
  check(!json.includes('undefined'), 'no undefined values in an update');
  const next = clone(room) as unknown as Tree;
  for (const [path, value] of Object.entries(updates)) setPath(next, path, value);
  return next as unknown as PartyRoom;
}

// ─── Fixtures ──────────────────────────────────────────────────────────────

function newRoom(uids: string[]): PartyRoom {
  const room: PartyRoom = {
    hostUid: 'host',
    createdAt: 0,
    settings: { ...DEFAULT_SETTINGS, rounds: 2 },
    game: lobbyGame(),
    players: {},
  };
  uids.forEach((uid, i) => {
    room.players![uid] = { name: uid.toUpperCase(), lang: i % 2 ? 'he' : 'en', score: 0, connected: true, joinedAt: i };
  });
  return room;
}

function drawFor(room: PartyRoom, uid: string): PartyRoom {
  return apply(room, { [`drawings/${roundKey(room.game.round)}/${uid}`]: { strokes: [{ c: 0, w: 1, p: [1, 2, 3, 4] }], at: 1 } });
}

function realOf(room: PartyRoom, artist: string) {
  const secret = room.secret![artist];
  const prompt = promptById(secret.promptId)!;
  return { en: prompt.en, he: prompt.he };
}

// ─── Tests ─────────────────────────────────────────────────────────────────

function testNormalize() {
  check(tidyTitle('  A Cat   on a Bike!! ') === 'a cat on a bike', 'tidy trims, collapses, drops punctuation, lowercases');
  check(matchKey('The cat-on a bike') === matchKey('cat on a bike'), 'leading article and punctuation ignored');
  check(matchKey('apple') === 'apple', 'a word starting with "a" keeps it');
  check(sameTitle({ en: 'x', he: 'חתול רוכב על אופניים' }, { en: 'y', he: 'חתול רוכב על אופניים!' }), 'Hebrew match is enough');
  check(!sameTitle({ en: '', he: '' }, { en: '', he: '' }), 'empty titles never match');
}

function testPromptsUnique() {
  const ids = new Set(PROMPTS.map((p) => p.id));
  check(ids.size === PROMPTS.length, 'prompt ids are unique');
  check(PROMPTS.every((p) => p.en.trim() && p.he.trim()), 'every prompt has both languages');
  check(PROMPTS.every((p) => /[א-ת]/.test(p.he)), 'every Hebrew prompt contains Hebrew letters');
}

function testFullGame() {
  const rng = createRNG(42);
  const uids = ['ann', 'ben', 'cal'];
  let room = newRoom(uids);
  let now = 1_000_000;

  check(step(room, now, rng) === null, 'lobby does nothing on its own');
  check(startGame(newRoom(['solo']), now, rng) === null, 'cannot start with one player');

  room = apply(room, startGame(room, now, rng));
  check(room.game.phase === 'DRAW' && room.game.round === 1, 'start -> round 1 drawing');
  check(Object.keys(room.secret ?? {}).length === 3, 'every player got a secret prompt');
  const promptIds = Object.values(room.secret!).map((s) => s.promptId);
  check(new Set(promptIds).size === 3, 'prompts are distinct');

  // Two drawings in: still waiting for the third.
  room = drawFor(drawFor(room, 'ann'), 'ben');
  check(step(room, now + 1000, rng) === null, 'waits for the last drawing');
  room = drawFor(room, 'cal');
  room = apply(room, step(room, now + 2000, rng));
  check(room.game.phase === 'FAKE', 'all drawings in -> bluffing');
  check(room.game.turnOrder?.length === 3, 'three turns this round');

  // Play the three turns.
  const expected: Record<string, number> = { ann: 0, ben: 0, cal: 0 };
  for (let turn = 0; turn < 3; turn++) {
    const artist = currentArtist(room.game)!;
    const tk = currentTurnKey(room.game)!;
    const others = uids.filter((u) => u !== artist);
    const real = realOf(room, artist);

    // Turn 0: first bluffer types the truth. Other turns: two different lies.
    if (turn === 0) {
      room = apply(room, { [`fakes/${tk}/${others[0]}`]: { ...real, original: real.en, at: 1 } });
      room = apply(room, { [`fakes/${tk}/${others[1]}`]: { en: 'a lie', he: 'שקר', original: 'a lie', at: 2 } });
    } else {
      room = apply(room, { [`fakes/${tk}/${others[0]}`]: { en: `lie ${turn} a`, he: `שקר ${turn} א`, original: 'x', at: 1 } });
      room = apply(room, { [`fakes/${tk}/${others[1]}`]: { en: `lie ${turn} b`, he: `שקר ${turn} ב`, original: 'y', at: 2 } });
    }
    now += 5000;
    room = apply(room, step(room, now, rng));
    check(room.game.phase === 'VOTE', `turn ${turn}: fakes in -> voting`);
    const options = room.game.options ?? [];
    const truth = options.find((o) => o.isTruth)!;
    check(Boolean(truth), `turn ${turn}: the truth is on the board`);

    if (turn === 0) {
      check(room.game.truthFinders?.[0] === others[0], 'a fake equal to the truth makes a truth finder');
      check(options.length === 2, 'the truth-equal fake is not shown as an option');
      // Only others[1] votes; votes for the truth.
      room = apply(room, { [`votes/${tk}/${others[1]}`]: truth.id });
      expected[others[0]] += SCORE_TRUTH;
      expected[others[1]] += SCORE_TRUTH;
      expected[artist] += 2 * SCORE_ARTIST;
    } else {
      check(options.length === 3, `turn ${turn}: truth + two lies`);
      const lieA = options.find((o) => o.authors?.includes(others[0]))!;
      // others[1] falls for others[0]'s lie; others[0] finds the truth.
      room = apply(room, { [`votes/${tk}/${others[1]}`]: lieA.id });
      check(step(room, now + 100, rng) === null, `turn ${turn}: waits for the last vote`);
      room = apply(room, { [`votes/${tk}/${others[0]}`]: truth.id });
      expected[others[0]] += SCORE_FOOL + SCORE_TRUTH;
      expected[artist] += SCORE_ARTIST;
    }

    now += 1000;
    room = apply(room, step(room, now, rng));
    check(room.game.phase === 'READY_REVEAL', `turn ${turn}: votes in -> waits for the host`);
    check(room.game.deadline === 0, `turn ${turn}: the reveal gate has no timer`);
    check(step(room, now + 10 * 60_000, rng) === null, `turn ${turn}: the gate never opens on its own`);
    check(uids.every((u) => room.players![u].score === (turn === 0 ? 0 : room.players![u].score)), `turn ${turn}: no points before the reveal`);
    check(revealNow({ ...room, game: { ...room.game, phase: 'VOTE' } }) === null, 'Reveal does nothing outside the gate');
    room = apply(room, revealNow(room));
    room = apply(room, step(room, now, rng));
    check(room.game.phase === 'REVEAL', `turn ${turn}: host presses Reveal -> reveal`);
    check(room.game.forceAdvance === undefined, `turn ${turn}: the reveal press does not leak into the next phase`);
    for (const uid of uids) {
      check(room.players![uid].score === expected[uid], `turn ${turn}: ${uid} has ${expected[uid]} (got ${room.players![uid].score})`);
    }
    check(step(room, now + REVEAL_MS - 1, rng) === null, 'reveal holds until its timer');
    now += REVEAL_MS;
    room = apply(room, step(room, now, rng));
  }

  check(room.game.phase === 'SCORES', 'after the last turn -> scores');
  now += SCORES_MS;
  room = apply(room, step(room, now, rng));
  check(room.game.phase === 'DRAW' && room.game.round === 2, 'scores -> round 2 drawing');
  const round2Prompts = Object.values(room.secret!).map((s) => s.promptId);
  check(round2Prompts.every((id) => !promptIds.includes(id)), 'round 2 prompts are fresh');

  // Round 2: nobody draws. The game waits past the deadline until the host skips.
  now = room.game.deadline + GRACE_MS + 60_000;
  check(step(room, now, rng) === null, 'drawing waits for everyone, even after the deadline');
  room = apply(room, skipPhase(room));
  room = apply(room, step(room, now, rng));
  check(room.game.phase === 'SCORES', 'host skips with no drawings -> scores');
  now += SCORES_MS;
  room = apply(room, step(room, now, rng));
  check(room.game.phase === 'FINAL', 'last round -> final');
  check(step(room, now + 99999, rng) === null, 'final stays put');

  // Play again resets scores.
  room = apply(room, startGame(room, now, rng));
  check(room.game.phase === 'DRAW' && uids.every((u) => room.players![u].score === 0), 'play again resets scores');
  check(!room.drawings && !room.fakes, 'play again clears the last game');
}

function testPauseSkipDisconnect() {
  const rng = createRNG(7);
  let room = newRoom(['ann', 'ben', 'cal']);
  let now = 5_000_000;
  room = apply(room, startGame(room, now, rng));
  const deadline = room.game.deadline;

  room = apply(room, pauseGame(room, now + 10_000));
  check(room.game.paused, 'paused');
  check(room.game.pausedRemaining === deadline - now - 10_000, 'pause keeps the time left');
  check(step(room, deadline + 60_000, rng) === null, 'a paused game never times out');
  room = apply(room, resumeGame(room, now + 100_000));
  check(room.game.deadline === now + 100_000 + (deadline - now - 10_000), 'resume restores the time left');

  // Drawing waits for everyone, a dropped phone included, until the host skips.
  room = apply(room, { 'players/cal/connected': false });
  room = drawFor(drawFor(room, 'ann'), 'ben');
  now += 101_000;
  check(step(room, now + 60_000, rng) === null, 'drawing waits for a disconnected player too');
  room = apply(room, skipPhase(room));
  check(room.game.forceAdvance === true, 'skip sets the force flag');
  room = apply(room, step(room, now, rng));
  check(room.game.phase === 'FAKE', 'host continues without the missing drawing');
  check(room.game.turnOrder?.length === 2, 'only drawings that exist get turns');
  check(room.game.forceAdvance === undefined, 'the force flag is cleared by the transition');
  check(step(room, now + 1000, rng) === null, 'the next phase does not skip itself');

  // Skip ends the bluff phase now; with no bluffs there is nothing to vote on.
  room = apply(room, skipPhase(room));
  room = apply(room, step(room, now, rng));
  check(room.game.phase === 'READY_REVEAL', 'skip with no fakes -> straight to the reveal gate');
  room = apply(room, skipPhase(room));
  room = apply(room, step(room, now, rng));
  check(room.game.phase === 'REVEAL', 'skip at the gate reveals');

  // Version guard: every transition bumps the version.
  const v = room.game.version;
  room = apply(room, endGame(room));
  check(room.game.phase === 'FINAL' && room.game.version === v + 1, 'end game -> final, version bumped');
  room = apply(room, backToLobby(room));
  check(room.game.phase === 'LOBBY' && !room.secret, 'back to lobby clears the round');
}

function testDuplicateFakesMerge() {
  const rng = createRNG(3);
  let room = newRoom(['ann', 'ben', 'cal', 'dan']);
  room = apply(room, startGame(room, 0, rng));
  for (const u of ['ann', 'ben', 'cal', 'dan']) room = drawFor(room, u);
  room = apply(room, step(room, 1, rng));
  const artist = currentArtist(room.game)!;
  const tk = currentTurnKey(room.game)!;
  const others = ['ann', 'ben', 'cal', 'dan'].filter((u) => u !== artist);
  room = apply(room, { [`fakes/${tk}/${others[0]}`]: { en: 'the same lie', he: 'אותו שקר', original: 'a', at: 1 } });
  room = apply(room, { [`fakes/${tk}/${others[1]}`]: { en: 'same lie!', he: 'משהו אחר', original: 'b', at: 2 } });
  room = apply(room, { [`fakes/${tk}/${others[2]}`]: { en: 'different', he: 'שונה', original: 'c', at: 3 } });
  const { options } = buildOptions(room, room.game, rng);
  const merged = options.find((o) => (o.authors ?? []).length === 2);
  check(options.length === 3, 'identical lies merge into one option');
  check(Boolean(merged), 'the merged option keeps both authors');
}

testNormalize();
testPromptsUnique();
testFullGame();
testPauseSkipDisconnect();
testDuplicateFakesMerge();

if (failures > 0) {
  console.error(`\n${failures} of ${checks} checks failed`);
  process.exit(1);
}
console.log(`All ${checks} Sketch Bluff checks passed`);
