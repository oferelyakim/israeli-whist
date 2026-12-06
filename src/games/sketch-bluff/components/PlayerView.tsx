import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from '../../../i18n/LanguageContext';
import { promptById } from '../data/prompts';
import { currentArtist, currentTurnKey, flowStep, phaseTotalSeconds } from '../engine/host-engine';
import { rankedPlayers } from '../engine/common';
import { MAX_TITLE_LENGTH } from '../engine/normalize';
import { useCountdown, usePartyRoom, useServerNow } from '../hooks/useParty';
import {
  PartyNotFoundError,
  clearSession,
  findMyPlayer,
  joinParty,
  leaveParty,
  saveSession,
  submitDrawing,
  submitFake,
  submitVote,
  translateTitle,
  watchPresence,
} from '../net/party-room';
import type { PartyLang, PartyRoom, Stroke } from '../types';
import { AVATARS, modeOf, roundKey } from '../types';
import { DrawCanvas } from './DrawCanvas';
import { CountdownBar, StepBar, Waiting } from './Flow';
import { QuipsAnswerPanel, QuipsVotePanel } from './quips/QuipsPhone';
import { SpyCluePanel, SpyVotePanel } from './spy/SpyPhone';

const DRAFT_KEY = 'sketch-bluff-draft';
const NAME_KEY = 'sketch-bluff-name';

interface Draft {
  code: string;
  round: number;
  strokes: Stroke[];
}

function loadDraft(code: string, round: number): Stroke[] {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return [];
    const draft = JSON.parse(raw) as Draft;
    return draft.code === code && draft.round === round && Array.isArray(draft.strokes) ? draft.strokes : [];
  } catch {
    return [];
  }
}

function saveDraft(draft: Draft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* a lost draft only matters if the phone also reloads */
  }
}

function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

// ─── Phase panels ──────────────────────────────────────────────────────────

function DrawPanel({ code, room, uid, seconds, serverNow }: {
  code: string;
  room: PartyRoom;
  uid: string;
  seconds: number;
  serverNow: () => number;
}) {
  const { t, language } = useTranslation();
  const game = room.game;
  const [strokes, setStrokes] = useState<Stroke[]>(() => loadDraft(code, game.round));
  const [sending, setSending] = useState(false);
  const autoSent = useRef(false);
  const submitted = Boolean(room.drawings?.[roundKey(game.round)]?.[uid]);
  const secret = room.secret?.[uid];
  const prompt = secret && secret.round === game.round ? promptById(secret.promptId) : undefined;

  const change = (next: Stroke[]) => {
    setStrokes(next);
    saveDraft({ code, round: game.round, strokes: next });
  };

  const submit = () => {
    if (submitted || sending) return;
    setSending(true);
    submitDrawing(code, game.round, uid, { strokes, at: Date.now() })
      .catch((e: unknown) => console.error('drawing', e))
      .finally(() => setSending(false));
  };

  // Time's up: hand in whatever is on the pad rather than nothing.
  useEffect(() => {
    if (seconds > 0 || game.paused || submitted || autoSent.current || game.deadline === 0) return;
    if (serverNow() < game.deadline) return;
    autoSent.current = true;
    submitDrawing(code, game.round, uid, { strokes, at: Date.now() }).catch((e: unknown) => console.error('drawing', e));
  }, [seconds, game.paused, game.deadline, submitted, code, game.round, uid, strokes, serverNow]);

  if (submitted) return <Waiting text={t('sketch.player.drawn')} />;
  if (seconds === 0 && game.deadline > 0 && !game.paused) return <Waiting text={t('sketch.player.timeUpSending')} />;
  if (!prompt) return <Waiting text={t('sketch.player.nextRound')} />;

  return (
    <div className="sb-phone-draw">
      <div className="sb-prompt-label">{t('sketch.player.yourPrompt')}</div>
      <div className="sb-prompt">{language === 'he' ? prompt.he : prompt.en}</div>
      <DrawCanvas strokes={strokes} onChange={change} disabled={sending} />
      <button className="sb-btn sb-btn-big" disabled={sending || strokes.length === 0} onClick={submit}>
        {t('sketch.player.submitDrawing')}
      </button>
    </div>
  );
}

function FakePanel({ code, room, uid, lang }: { code: string; room: PartyRoom; uid: string; lang: PartyLang }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const tk = currentTurnKey(room.game);
  const artist = currentArtist(room.game);

  if (!tk || !artist) return null;
  if (artist === uid) return <Waiting text={t('sketch.player.yourDrawing')} />;
  if (room.fakes?.[tk]?.[uid]) return <Waiting text={t('sketch.player.fakeIn')} />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const original = text.trim();
    if (!original || sending) return;
    setSending(true);
    const title = await translateTitle(original, lang);
    try {
      await submitFake(code, tk, uid, { en: title.en, he: title.he, original, at: Date.now() });
    } catch (err) {
      console.error('fake', err);
      setSending(false);
    }
  };

  return (
    <form className="sb-phone-form" onSubmit={submit}>
      <div className="sb-prompt-label">{t('sketch.player.fakePrompt')}</div>
      <input
        className="sb-input"
        value={text}
        maxLength={MAX_TITLE_LENGTH}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('sketch.player.fakePlaceholder')}
        dir={lang === 'he' ? 'rtl' : 'ltr'}
        autoFocus
        disabled={sending}
      />
      <button className="sb-btn sb-btn-big" type="submit" disabled={sending || !text.trim()}>
        {sending ? t('sketch.player.translating') : t('sketch.player.submitFake')}
      </button>
    </form>
  );
}

function VotePanel({ code, room, uid, lang }: { code: string; room: PartyRoom; uid: string; lang: PartyLang }) {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const tk = currentTurnKey(room.game);
  const artist = currentArtist(room.game);
  if (!tk || !artist) return null;
  if (artist === uid) return <Waiting text={t('sketch.player.watchVotes')} />;
  if ((room.game.truthFinders ?? []).includes(uid)) return <Waiting text={t('sketch.player.foundTruth')} />;
  if (room.votes?.[tk]?.[uid]) return <Waiting text={t('sketch.player.voted')} />;

  const options = (room.game.options ?? []).filter((o) => !(o.authors ?? []).includes(uid));
  const vote = (optionId: string) => {
    if (sending) return;
    setSending(true);
    submitVote(code, tk, uid, optionId)
      .catch((e: unknown) => console.error('vote', e))
      .finally(() => setSending(false));
  };

  return (
    <div className="sb-phone-vote">
      <div className="sb-prompt-label">{t('sketch.player.votePrompt')}</div>
      {options.map((o) => (
        <button key={o.id} className="sb-vote-btn" disabled={sending} onClick={() => vote(o.id)} dir={lang === 'he' ? 'rtl' : 'ltr'}>
          {lang === 'he' ? o.he : o.en}
        </button>
      ))}
    </div>
  );
}

function ScorePanel({ room, uid }: { room: PartyRoom; uid: string }) {
  const { t } = useTranslation();
  const me = room.players?.[uid];
  const delta = room.game.phase === 'REVEAL' ? room.game.reveal?.deltas?.[uid] ?? 0 : 0;
  const ranked = rankedPlayers(room);
  const wasOdd = modeOf(room) === 'spy' && room.game.phase === 'REVEAL' && room.game.spyUid === uid;
  const rank = ranked.indexOf(uid) + 1;
  return (
    <div className="sb-phone-score">
      {room.game.phase === 'REVEAL' && (
        <div className={`sb-delta ${delta > 0 ? 'sb-delta-up' : ''}`}>{delta > 0 ? `+${delta}` : t('sketch.player.noPoints')}</div>
      )}
      {wasOdd && <div className="sb-badge">{t('spy.player.youWereOdd')}</div>}
      <div className="sb-my-score">{t('sketch.player.score', { n: me?.score ?? 0 })}</div>
      {rank > 0 && <div className="sb-muted">{t('sketch.player.rank', { n: rank, total: ranked.length })}</div>}
      <div className="sb-muted">{t('sketch.player.lookAtTv')}</div>
    </div>
  );
}


// ─── The phone screen ──────────────────────────────────────────────────────

interface PlayerViewProps {
  code: string;
  onExit: () => void;
}

export function PlayerView({ code, onExit }: PlayerViewProps) {
  const { t, language, setLanguage } = useTranslation();
  const [uid, setUid] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [name, setName] = useState(loadName);
  const [lang, setLang] = useState<PartyLang>(language);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [avatar, setAvatar] = useState<string>(() => AVATARS[Math.floor(Math.random() * AVATARS.length)]);
  // Subscribe once the sign-in check is done, so the join form can grey out taken icons.
  const { room, status } = usePartyRoom(checking ? null : code);
  const serverNow = useServerNow();
  const game = room?.game;
  const seconds = useCountdown(game?.deadline ?? 0, game?.paused ?? false, game?.pausedRemaining ?? 0, serverNow);

  // Been here before on this phone? Go straight back in as the same player.
  useEffect(() => {
    let cancelled = false;
    findMyPlayer(code)
      .then(async (found) => {
        if (cancelled || !found) return;
        await joinParty(code, found.player.name, found.player.lang, found.player.avatar);
        if (cancelled) return;
        setLanguage(found.player.lang);
        setLang(found.player.lang);
        setUid(found.uid);
        saveSession({ code, role: 'player' });
      })
      .catch((e: unknown) => console.error('rejoin', e))
      .finally(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [code, setLanguage]);

  useEffect(() => (uid ? watchPresence(code, uid) : undefined), [code, uid]);

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || joining) return;
    setJoining(true);
    setError('');
    try {
      const id = await joinParty(code, trimmed, lang, myAvatar);
      try { localStorage.setItem(NAME_KEY, trimmed); } catch { /* ignore */ }
      setLanguage(lang);
      saveSession({ code, role: 'player' });
      setUid(id);
    } catch (err) {
      setError(err instanceof PartyNotFoundError ? t('sketch.noSuchRoom') : t('sketch.joinFailed'));
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = () => {
    if (uid) leaveParty(code, uid).catch((e: unknown) => console.error('leave', e));
    clearSession();
    onExit();
  };

  const dir = language === 'he' ? 'rtl' : 'ltr';
  const taken = new Set(Object.entries(room?.players ?? {}).filter(([id]) => id !== uid).map(([, p]) => p.avatar));
  // If someone grabbed our pick first, fall back to the first free icon.
  const myAvatar = !taken.has(avatar) ? avatar : AVATARS.find((a) => !taken.has(a)) ?? avatar;

  if (checking) return <div className="sb-phone sb-center" dir={dir}>{t('common.loading')}</div>;

  if (!uid) {
    return (
      <div className="sb-phone" dir={dir}>
        <form className="sb-phone-form sb-join-form" onSubmit={handleJoin}>
          <h1 className="sb-phone-title">{t('registry.sketchBluff.name')}</h1>
          <div className="sb-prompt-label">{t('sketch.roomCode')}</div>
          <div className="sb-join-code sb-join-code-small" dir="ltr">{code}</div>
          <input
            className="sb-input"
            value={name}
            maxLength={16}
            onChange={(e) => setName(e.target.value)}
            placeholder={t('sketch.yourName')}
            autoFocus
          />
          <div className="sb-prompt-label">{t('sketch.pickIcon')}</div>
          <div className="sb-avatar-grid">
            {AVATARS.map((a) => (
              <button
                key={a}
                type="button"
                className={`sb-avatar-pick ${a === myAvatar ? 'sb-avatar-pick-on' : ''}`}
                disabled={taken.has(a)}
                onClick={() => setAvatar(a)}
              >
                {a}
              </button>
            ))}
          </div>
          <div className="sb-prompt-label">{t('sketch.yourLanguage')}</div>
          <div className="sb-seg sb-seg-wide">
            <button type="button" className={`sb-seg-btn ${lang === 'he' ? 'sb-seg-on' : ''}`} onClick={() => { setLang('he'); setLanguage('he'); }}>עברית</button>
            <button type="button" className={`sb-seg-btn ${lang === 'en' ? 'sb-seg-on' : ''}`} onClick={() => { setLang('en'); setLanguage('en'); }}>English</button>
          </div>
          {status === 'missing' && <div className="sb-error">{t('sketch.noSuchRoom')}</div>}
          {error && <div className="sb-error">{error}</div>}
          <button className="sb-btn sb-btn-big" type="submit" disabled={joining || !name.trim()}>{t('sketch.join')}</button>
          <button className="sb-btn sb-btn-ghost" type="button" onClick={onExit}>{t('common.backToMenu')}</button>
        </form>
      </div>
    );
  }

  if (status === 'missing') {
    return (
      <div className="sb-phone sb-center" dir={dir}>
        <p>{t('sketch.roomClosed')}</p>
        <button className="sb-btn" onClick={() => { clearSession(); onExit(); }}>{t('common.backToMenu')}</button>
      </div>
    );
  }
  if (!room || !game) return <div className="sb-phone sb-center" dir={dir}>{t('common.loading')}</div>;

  const me = room.players?.[uid];
  const inRound = (game.roundPlayers ?? []).includes(uid);
  const mode = modeOf(room);
  const step = flowStep(mode, game.phase);
  const timed = game.deadline > 0 && game.phase !== 'LOBBY' && game.phase !== 'FINAL';

  let body: React.ReactNode;
  if (game.phase === 'LOBBY') {
    body = <Waiting text={t('sketch.player.inLobby', { name: me?.name ?? '' })} />;
  } else if (game.phase === 'FINAL') {
    body = <ScorePanel room={room} uid={uid} />;
  } else if (!inRound) {
    body = <Waiting text={t('sketch.player.nextRound')} />;
  } else if (mode === 'quips' && game.phase === 'ANSWER') {
    body = <QuipsAnswerPanel key={`${code}:${game.round}`} code={code} room={room} uid={uid} lang={lang} />;
  } else if (mode === 'quips' && game.phase === 'VOTE') {
    body = <QuipsVotePanel key={`${game.round}:${game.turnIndex}`} code={code} room={room} uid={uid} lang={lang} />;
  } else if (mode === 'spy' && game.phase === 'CLUE') {
    body = <SpyCluePanel code={code} room={room} uid={uid} lang={lang} />;
  } else if (mode === 'spy' && game.phase === 'VOTE') {
    body = <SpyVotePanel key={game.round} code={code} room={room} uid={uid} lang={lang} />;
  } else if (game.phase === 'DRAW') {
    body = <DrawPanel key={`${code}:${game.round}`} code={code} room={room} uid={uid} seconds={seconds} serverNow={serverNow} />;
  } else if (game.phase === 'FAKE') {
    body = <FakePanel key={currentTurnKey(game) ?? ''} code={code} room={room} uid={uid} lang={lang} />;
  } else if (game.phase === 'VOTE') {
    body = <VotePanel key={currentTurnKey(game) ?? ''} code={code} room={room} uid={uid} lang={lang} />;
  } else if (game.phase === 'READY_REVEAL') {
    body = <Waiting text={t('sketch.player.readyReveal')} />;
  } else {
    body = <ScorePanel room={room} uid={uid} />;
  }

  return (
    <div className="sb-phone" dir={dir}>
      <header className="sb-phone-bar">
        <span className="sb-avatar sb-avatar-big" aria-hidden>{me?.avatar ?? '🙂'}</span>
        <span className="sb-phone-name">{me?.name}</span>
        <span className="sb-phone-code" dir="ltr">{code}</span>
        <button className="sb-btn sb-btn-small sb-btn-ghost" onClick={handleLeave}>{t('sketch.leave')}</button>
      </header>
      {inRound && step >= 0 && <StepBar mode={mode} step={step} compact />}
      {timed && inRound && <CountdownBar seconds={seconds} total={phaseTotalSeconds(room)} paused={game.paused} />}
      <main className="sb-phone-main">{body}</main>
      {game.paused && <div className="sb-paused-overlay">{t('sketch.paused')}</div>}
    </div>
  );
}
