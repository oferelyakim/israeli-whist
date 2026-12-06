import { useTranslation } from '../../../i18n/LanguageContext';
import type { TranslationKey } from '../../../i18n/translations';
import { playersByJoin, rankedPlayers } from '../engine/common';
import type { PartyMode, PartyRoom } from '../types';

interface StepDef { icon: string; label: TranslationKey }

const FLOW_STEPS: Record<PartyMode, StepDef[]> = {
  sketch: [
    { icon: '✏️', label: 'sketch.step.draw' },
    { icon: '🤥', label: 'sketch.step.bluff' },
    { icon: '🗳️', label: 'sketch.step.vote' },
    { icon: '🎉', label: 'sketch.step.reveal' },
  ],
  quips: [
    { icon: '✍️', label: 'sketch.step.answer' },
    { icon: '🗳️', label: 'sketch.step.vote' },
    { icon: '🎉', label: 'sketch.step.reveal' },
  ],
  spy: [
    { icon: '💬', label: 'sketch.step.clues' },
    { icon: '🕵️', label: 'sketch.step.vote' },
    { icon: '🎉', label: 'sketch.step.reveal' },
  ],
};

/** The game's steps (e.g. Draw → Bluff → Vote → Reveal), with the current one lit. */
export function StepBar({ mode, step, compact = false }: { mode: PartyMode; step: number; compact?: boolean }) {
  const { t } = useTranslation();
  if (step < 0) return null;
  return (
    <ol className={`sb-steps ${compact ? 'sb-steps-compact' : ''}`}>
      {FLOW_STEPS[mode].map((s, i) => (
        <li key={s.label} className={`sb-step ${i === step ? 'sb-step-on' : ''} ${i < step ? 'sb-step-done' : ''}`}>
          <span className="sb-step-icon" aria-hidden>{s.icon}</span>
          <span className="sb-step-label">{t(s.label)}</span>
        </li>
      ))}
    </ol>
  );
}

const RING_R = 44;
const RING_C = 2 * Math.PI * RING_R;

/** Big circular countdown for the TV: the ring empties as time runs out. */
export function CountdownRing({ seconds, total, paused }: { seconds: number; total: number; paused: boolean }) {
  const fraction = total > 0 ? Math.min(1, seconds / total) : 0;
  const low = seconds <= 5 && !paused;
  return (
    <div className={`sb-ring ${low ? 'sb-ring-low' : ''}`} role="timer" aria-live="off">
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="sb-ring-track" cx="50" cy="50" r={RING_R} />
        <circle
          className="sb-ring-fill"
          cx="50"
          cy="50"
          r={RING_R}
          strokeDasharray={RING_C}
          strokeDashoffset={RING_C * (1 - fraction)}
        />
      </svg>
      <span className="sb-ring-num">{paused ? '❚❚' : seconds}</span>
    </div>
  );
}

/** Thin bar plus seconds for the phone header. */
export function CountdownBar({ seconds, total, paused }: { seconds: number; total: number; paused: boolean }) {
  const fraction = total > 0 ? Math.min(1, seconds / total) : 0;
  const low = seconds <= 5 && !paused;
  return (
    <div className={`sb-cbar ${low ? 'sb-cbar-low' : ''}`}>
      <div className="sb-cbar-fill" style={{ width: `${fraction * 100}%` }} />
      <span className="sb-cbar-num">{paused ? '❚❚' : `${seconds}s`}</span>
    </div>
  );
}

/** A player's icon, with a neutral fallback for players who joined before avatars. */
export function Avatar({ room, uid, className = '' }: { room: PartyRoom; uid: string; className?: string }) {
  return <span className={`sb-avatar ${className}`} aria-hidden>{room.players?.[uid]?.avatar ?? '🙂'}</span>;
}

/** Icon plus name, used everywhere a player is mentioned on the TV. */
export function Who({ room, uid }: { room: PartyRoom; uid: string }) {
  return (
    <span className="sb-who">
      <Avatar room={room} uid={uid} />
      {room.players?.[uid]?.name ?? '?'}
    </span>
  );
}

/** Everyone in the room as chips; `done` marks who has handed in (true), who is pending (false) or not involved (null). */
export function PlayerChips({ room, done }: { room: PartyRoom; done?: (uid: string) => boolean | null }) {
  return (
    <div className="sb-chips">
      {playersByJoin(room).map((uid) => {
        const p = room.players![uid];
        const state = done?.(uid);
        return (
          <div
            key={uid}
            className={`sb-chip ${p.connected ? '' : 'sb-chip-off'} ${state === true ? 'sb-chip-done' : ''}`}
          >
            <Avatar room={room} uid={uid} />
            <span className="sb-chip-name">{p.name}</span>
            <span className="sb-chip-lang">{p.lang === 'he' ? 'עב' : 'EN'}</span>
            {state === true && <span className="sb-chip-check">✓</span>}
          </div>
        );
      })}
    </div>
  );
}

export function Leaderboard({ room, highlightDeltas }: { room: PartyRoom; highlightDeltas?: Record<string, number> }) {
  return (
    <ol className="sb-board">
      {rankedPlayers(room).map((uid, i) => {
        const p = room.players![uid];
        const delta = highlightDeltas?.[uid] ?? 0;
        return (
          <li key={uid} className={`sb-board-row ${i === 0 ? 'sb-board-first' : ''}`}>
            <span className="sb-board-rank">{i + 1}</span>
            <Avatar room={room} uid={uid} className="sb-avatar-big" />
            <span className="sb-board-name">{p.name}</span>
            {delta > 0 && <span className="sb-board-delta">+{delta}</span>}
            <span className="sb-board-score">{p.score}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Two languages, one under the other: Hebrew on top (right-aligned), English below. */
export function Bilingual({ text, className = '' }: { text: { en: string; he: string }; className?: string }) {
  return (
    <div className={`sb-bi ${className}`}>
      <div className="sb-option-he" dir="rtl">{text.he}</div>
      <div className="sb-option-en" dir="ltr">{text.en}</div>
    </div>
  );
}

/** Phone: a pulsing dot and a line of text while the player waits for others. */
export function Waiting({ text }: { text: string }) {
  return (
    <div className="sb-phone-wait">
      <div className="sb-wait-dot" />
      <p>{text}</p>
    </div>
  );
}
