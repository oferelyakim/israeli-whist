import { useTranslation } from '../../../i18n/LanguageContext';
import type { TranslationKey } from '../../../i18n/translations';
import type { FlowStep } from '../engine/host-engine';
import type { PartyRoom } from '../types';

const STEPS: { icon: string; label: TranslationKey }[] = [
  { icon: '✏️', label: 'sketch.step.draw' },
  { icon: '🤥', label: 'sketch.step.bluff' },
  { icon: '🗳️', label: 'sketch.step.vote' },
  { icon: '🎉', label: 'sketch.step.reveal' },
];

/** Draw → Bluff → Vote → Reveal, with the current step lit. */
export function StepBar({ step, compact = false }: { step: FlowStep; compact?: boolean }) {
  const { t } = useTranslation();
  if (step < 0) return null;
  return (
    <ol className={`sb-steps ${compact ? 'sb-steps-compact' : ''}`}>
      {STEPS.map((s, i) => (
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
