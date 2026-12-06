import { useCallback, useEffect, useRef } from 'react';
import { currentArtist, step } from '../engine/host-engine';
import type { Rng } from '../engine/host-engine';
import { promptById } from '../data/prompts';
import { applyUpdates, translateTitle } from '../net/party-room';
import type { PartyRoom, RoomUpdates } from '../types';
import { turnKey } from '../types';

const TICK_MS = 400;
const rng: Rng = Math.random;

/**
 * Runs the game on the host screen: ticks the pure engine against the latest
 * room snapshot and writes whatever transition it returns.
 *
 * `game.version` guards against double transitions: once an update for
 * version N is sent, nothing else is sent until a snapshot newer than N
 * arrives (or the write fails).
 */
export function useHostDriver(code: string, room: PartyRoom | null, serverNow: () => number) {
  const roomRef = useRef(room);
  const sentForVersion = useRef(-1);
  const requestedTitles = useRef(new Set<string>());

  useEffect(() => {
    roomRef.current = room;
  }, [room]);

  const send = useCallback(
    (build: (room: PartyRoom, now: number) => RoomUpdates | null) => {
      const current = roomRef.current;
      if (!current) return;
      if (sentForVersion.current >= current.game.version) return; // waiting for our last write to echo back
      const updates = build(current, serverNow());
      if (!updates) return;
      sentForVersion.current = current.game.version;
      applyUpdates(code, updates).catch((e: unknown) => {
        console.error('host update failed', e);
        sentForVersion.current = -1;
      });
    },
    [code, serverNow]
  );

  // The tick.
  useEffect(() => {
    const id = window.setInterval(() => send((r, now) => step(r, now, rng)), TICK_MS);
    return () => window.clearInterval(id);
  }, [send]);

  // Once the drawings are in, rewrite every real title through the same
  // translator the fakes go through, so the truth doesn't stand out by style.
  const phase = room?.game.phase;
  const round = room?.game.round ?? 0;
  const turnOrderKey = (room?.game.turnOrder ?? []).join(',');
  useEffect(() => {
    const current = roomRef.current;
    if (!current || phase !== 'FAKE') return;
    for (const artist of current.game.turnOrder ?? []) {
      const tk = turnKey(round, artist);
      if (current.realTitles?.[tk] || requestedTitles.current.has(tk)) continue;
      const secret = current.secret?.[artist];
      const prompt = secret ? promptById(secret.promptId) : undefined;
      if (!prompt) continue;
      requestedTitles.current.add(tk);
      translateTitle(prompt.en, 'en')
        .then((title) => {
          // Untranslated fallback would show English on Hebrew phones: keep the hand-written pair instead.
          const pair = title.translated ? { en: title.en, he: title.he } : { en: prompt.en, he: prompt.he };
          return applyUpdates(code, { [`realTitles/${tk}`]: pair });
        })
        .catch((e: unknown) => console.error('real title', e));
    }
  }, [code, phase, round, turnOrderKey]);

  return { send, currentArtist: room ? currentArtist(room.game) : null };
}
