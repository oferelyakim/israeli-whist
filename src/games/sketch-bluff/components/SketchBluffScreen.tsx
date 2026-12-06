import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { GameScreenProps } from '../../registry';
import { useTranslation } from '../../../i18n/LanguageContext';
import {
  clearSession,
  createParty,
  findMyPlayer,
  loadSession,
  normaliseCode,
  reclaimParty,
  saveSession,
} from '../net/party-room';
import { HostView } from './HostView';
import { PlayerView } from './PlayerView';
import './SketchBluff.css';

export interface SketchBluffEntry {
  /** Room code from a scanned QR (`/?party=CODE`). */
  partyCode?: string;
}

type View =
  | { kind: 'restoring' }
  | { kind: 'landing' }
  | { kind: 'host'; code: string }
  | { kind: 'player'; code: string };

function entryCode(settings: unknown): string | null {
  if (typeof settings !== 'object' || settings === null) return null;
  const code = (settings as SketchBluffEntry).partyCode;
  return typeof code === 'string' && code ? normaliseCode(code) : null;
}

function initialView(settings: unknown): View {
  const fromLink = entryCode(settings);
  if (fromLink) return { kind: 'player', code: fromLink };
  return loadSession() ? { kind: 'restoring' } : { kind: 'landing' };
}

/** Entry point: pick "host on this screen" or "join from my phone", or resume a saved session. */
export default function SketchBluffScreen({ settings, onBack }: GameScreenProps) {
  const { t, language } = useTranslation();
  const [view, setView] = useState<View>(() => initialView(settings));
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Reloaded mid-game? Put the host back on its room, or the phone back in its seat.
  useEffect(() => {
    if (view.kind !== 'restoring') return;
    const session = loadSession();
    if (!session) {
      setView({ kind: 'landing' });
      return;
    }
    if (session.role === 'player') {
      // Only jump back in if the room still has us; a closed room means the menu.
      findMyPlayer(session.code)
        .then((found) => {
          if (found) setView({ kind: 'player', code: session.code });
          else {
            clearSession();
            setView({ kind: 'landing' });
          }
        })
        .catch(() => setView({ kind: 'landing' }));
      return;
    }
    reclaimParty(session.code)
      .then((uid) => {
        if (uid) setView({ kind: 'host', code: session.code });
        else {
          clearSession();
          setView({ kind: 'landing' });
        }
      })
      .catch(() => setView({ kind: 'landing' }));
  }, [view.kind]);

  // Drop `?party=` from the address bar once used, so Back to Menu doesn't re-enter the room.
  useEffect(() => {
    if (!window.location.search.includes('party=')) return;
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  const exit = () => {
    clearSession();
    onBack();
  };

  const handleHost = async () => {
    setBusy(true);
    setError('');
    try {
      const { code: newCode } = await createParty();
      saveSession({ code: newCode, role: 'host' });
      setView({ kind: 'host', code: newCode });
    } catch (e) {
      console.error('create party', e);
      setError(t('sketch.createFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = (e: FormEvent) => {
    e.preventDefault();
    const normalised = normaliseCode(code);
    if (normalised.length === 4) setView({ kind: 'player', code: normalised });
  };

  if (view.kind === 'host') return <HostView code={view.code} onExit={exit} />;
  if (view.kind === 'player') return <PlayerView code={view.code} onExit={exit} />;
  if (view.kind === 'restoring') {
    return <div className="sb-phone sb-center">{t('common.reconnecting')}</div>;
  }

  return (
    <div className="sb-phone sb-landing" dir={language === 'he' ? 'rtl' : 'ltr'}>
      <h1 className="sb-phone-title">{t('registry.sketchBluff.name')}</h1>
      <p className="sb-muted">{t('sketch.landing.blurb')}</p>

      <section className="sb-landing-card">
        <h2>{t('sketch.landing.hostTitle')}</h2>
        <p className="sb-muted">{t('sketch.landing.hostHint')}</p>
        <button className="sb-btn sb-btn-big" disabled={busy} onClick={handleHost}>{t('sketch.landing.host')}</button>
      </section>

      <form className="sb-landing-card" onSubmit={handleJoin}>
        <h2>{t('sketch.landing.joinTitle')}</h2>
        <input
          className="sb-input sb-code-input"
          value={code}
          onChange={(e) => setCode(normaliseCode(e.target.value))}
          placeholder="ABCD"
          dir="ltr"
          autoCapitalize="characters"
          autoComplete="off"
        />
        <button className="sb-btn sb-btn-big" type="submit" disabled={normaliseCode(code).length !== 4}>{t('sketch.join')}</button>
      </form>

      {error && <div className="sb-error">{error}</div>}
      <button className="sb-btn sb-btn-ghost" onClick={exit}>{t('common.backToMenu')}</button>
    </div>
  );
}
