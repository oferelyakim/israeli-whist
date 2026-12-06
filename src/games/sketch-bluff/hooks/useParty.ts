import { useCallback, useEffect, useRef, useState } from 'react';
import { subscribeParty, watchServerOffset } from '../net/party-room';
import type { PartyRoom } from '../types';

export type RoomStatus = 'loading' | 'ready' | 'missing';

/** Live room snapshot. `missing` means the host closed it (or the code is wrong). */
export function usePartyRoom(code: string | null): { room: PartyRoom | null; status: RoomStatus } {
  const [state, setState] = useState<{ code: string | null; room: PartyRoom | null; status: RoomStatus }>({
    code,
    room: null,
    status: 'loading',
  });

  useEffect(() => {
    if (!code) return;
    return subscribeParty(code, (room) => {
      setState({ code, room, status: room ? 'ready' : 'missing' });
    });
  }, [code]);

  // A new code means the old snapshot no longer applies.
  if (state.code !== code) return { room: null, status: 'loading' };
  return { room: state.room, status: state.status };
}

/** Returns a function giving the current server-clock time in ms. */
export function useServerNow(): () => number {
  const offsetRef = useRef(0);
  useEffect(() => watchServerOffset((ms) => { offsetRef.current = ms; }), []);
  return useCallback(() => Date.now() + offsetRef.current, []);
}

/** Whole seconds left on the phase clock, refreshed four times a second. */
export function useCountdown(
  deadline: number,
  paused: boolean,
  pausedRemaining: number,
  serverNow: () => number
): number {
  // Re-render on a timer, but compute from the live props every render: a
  // value cached in state would still show the OLD phase's 0 for a moment
  // after a new deadline arrives, and the phone would auto-submit a blank pad.
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), 250);
    return () => window.clearInterval(id);
  }, []);

  if (paused) return Math.ceil(pausedRemaining / 1000);
  if (deadline <= 0) return 0;
  return Math.max(0, Math.ceil((deadline - serverNow()) / 1000));
}
