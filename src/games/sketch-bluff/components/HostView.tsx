import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useTranslation } from '../../../i18n/LanguageContext';
import type { TranslationKey } from '../../../i18n/translations';
import {
  backToLobby,
  connectedPlayers,
  currentArtist,
  currentTurnKey,
  endGame,
  flowStep,
  minPlayers,
  missingDrawings,
  pauseGame,
  phaseTotalSeconds,
  playersByJoin,
  resumeGame,
  revealNow,
  setMode,
  skipPhase,
  startGame,
} from '../engine/host-engine';
import { rankedPlayers } from '../engine/common';
import { useHostDriver } from '../hooks/useHostDriver';
import { useCountdown, usePartyRoom, useServerNow } from '../hooks/useParty';
import { applyUpdates, closeParty, joinUrl, loadDealtHistory, saveDealtHistory } from '../net/party-room';
import type { PartyMode, PartyRoom, Phase, SettingKey, VoteOption } from '../types';
import { MODE_SETTINGS, PARTY_MODES, SETTING_CHOICES, modeOf, roundKey, settingOf } from '../types';
import { DrawingView } from './DrawingView';
import { Avatar, CountdownRing, Leaderboard, PlayerChips, StepBar, Who } from './Flow';
import { QuipsHost } from './quips/QuipsHost';
import { SpyHost } from './spy/SpyHost';

const PHASE_LABEL: Record<Phase, TranslationKey> = {
  LOBBY: 'sketch.phase.lobby',
  DRAW: 'sketch.phase.draw',
  FAKE: 'sketch.phase.fake',
  ANSWER: 'quips.phase.answer',
  CLUE: 'spy.phase.clue',
  VOTE: 'sketch.phase.vote',
  READY_REVEAL: 'sketch.phase.reveal',
  REVEAL: 'sketch.phase.reveal',
  SCORES: 'sketch.phase.scores',
  FINAL: 'sketch.phase.final',
};

const SETTING_LABEL: Record<SettingKey, TranslationKey> = {
  rounds: 'sketch.settings.rounds',
  drawSeconds: 'sketch.settings.drawSeconds',
  fakeSeconds: 'sketch.settings.fakeSeconds',
  voteSeconds: 'sketch.settings.voteSeconds',
  answerSeconds: 'quips.settings.answerSeconds',
  clueSeconds: 'spy.settings.clueSeconds',
};

const MODE_INFO: Record<PartyMode, { icon: string; name: TranslationKey; blurb: TranslationKey; howTo: TranslationKey[] }> = {
  sketch: {
    icon: '🎨',
    name: 'party.mode.sketch',
    blurb: 'party.mode.sketchBlurb',
    howTo: ['sketch.howTo.draw', 'sketch.howTo.bluff', 'sketch.howTo.vote', 'sketch.howTo.reveal'],
  },
  quips: {
    icon: '😂',
    name: 'party.mode.quips',
    blurb: 'party.mode.quipsBlurb',
    howTo: ['quips.howTo.answer', 'quips.howTo.vote', 'quips.howTo.reveal'],
  },
  spy: {
    icon: '🕵️',
    name: 'party.mode.spy',
    blurb: 'party.mode.spyBlurb',
    howTo: ['spy.howTo.word', 'spy.howTo.clue', 'spy.howTo.vote', 'spy.howTo.reveal'],
  },
};

function nameOf(room: PartyRoom, uid: string): string {
  return room.players?.[uid]?.name ?? '?';
}

function useQrDataUrl(text: string): string | null {
  const [state, setState] = useState<{ text: string; url: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(text, { margin: 1, width: 360 })
      .then((url) => { if (!cancelled) setState({ text, url }); })
      .catch((e: unknown) => console.error('qr', e));
    return () => { cancelled = true; };
  }, [text]);
  return state?.text === text ? state.url : null;
}

// ─── Pieces ────────────────────────────────────────────────────────────────

function OptionBoard({ room, options, reveal }: { room: PartyRoom; options: VoteOption[]; reveal: boolean }) {
  const { t } = useTranslation();
  const result = room.game.reveal;
  const artist = currentArtist(room.game);
  return (
    <div className="sb-options">
      {options.map((o, i) => {
        const voters = result?.votesByOption?.[o.id] ?? [];
        return (
          <div
            key={o.id}
            className={`sb-option ${reveal && o.isTruth ? 'sb-option-truth' : ''}`}
            style={{ animationDelay: `${i * 0.08}s` }}
          >
            <div className="sb-option-he" dir="rtl">{o.he}</div>
            <div className="sb-option-en" dir="ltr">{o.en}</div>
            {reveal && (
              <div className="sb-option-reveal">
                <span className="sb-option-who">
                  {o.isTruth ? t('sketch.truth') : t('sketch.lie')}
                  {(o.isTruth ? (artist ? [artist] : []) : o.authors ?? []).map((a) => <Who key={a} room={room} uid={a} />)}
                </span>
                <span className="sb-option-voters">
                  {voters.length === 0
                    ? <span className="sb-muted">{t('sketch.noVotes')}</span>
                    : voters.map((v) => <Avatar key={v} room={room} uid={v} className="sb-avatar-vote" />)}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── The host screen ───────────────────────────────────────────────────────

interface HostViewProps {
  code: string;
  onExit: () => void;
}

export function HostView({ code, onExit }: HostViewProps) {
  const { t, language, setLanguage } = useTranslation();
  const { room, status } = usePartyRoom(code);
  const serverNow = useServerNow();
  const { send } = useHostDriver(code, room, serverNow);
  const url = joinUrl(code);
  const qr = useQrDataUrl(url);
  const game = room?.game;
  const seconds = useCountdown(game?.deadline ?? 0, game?.paused ?? false, game?.pausedRemaining ?? 0, serverNow);
  // Re-renders four times a second via useCountdown, so this tracks the clock too.
  const mode = room ? modeOf(room) : 'sketch';
  // Remember what this device has dealt, so a future room skips it.
  const usedKey = (game?.usedPrompts ?? []).join(',');
  useEffect(() => {
    if (usedKey) saveDealtHistory(usedKey.split(','));
  }, [usedKey]);
  const start = () => send((r, now) => startGame(r, now, Math.random, loadDealtHistory()));
  const timeUp = Boolean(game && game.deadline > 0 && !game.paused && serverNow() >= game.deadline);

  if (status === 'missing') {
    return (
      <div className="sb-host sb-center">
        <p>{t('sketch.roomClosed')}</p>
        <button className="sb-btn" onClick={onExit}>{t('common.backToMenu')}</button>
      </div>
    );
  }
  if (!room || !game) return <div className="sb-host sb-center">{t('common.loading')}</div>;

  const phase = game.phase;
  const artist = currentArtist(game);
  const tk = currentTurnKey(game);
  const drawing = artist ? room.drawings?.[roundKey(game.round)]?.[artist] : undefined;
  const need = minPlayers(room);
  const canStart = connectedPlayers(room).length >= need;
  const info = MODE_INFO[mode];
  const step = flowStep(mode, phase);
  const timed = game.deadline > 0 && phase !== 'LOBBY' && phase !== 'FINAL';

  const setSetting = (key: SettingKey, value: number) => {
    applyUpdates(code, { [`settings/${key}`]: value }).catch((e: unknown) => console.error('settings', e));
  };

  const handleClose = () => {
    if (!window.confirm(t('sketch.closeConfirm'))) return;
    closeParty(code).catch((e: unknown) => console.error('close', e)).finally(onExit);
  };

  return (
    <div className="sb-host" dir={language === 'he' ? 'rtl' : 'ltr'}>
      <header className="sb-host-bar">
        <div className="sb-host-title">{info.icon} {t(info.name)}</div>
        <div className="sb-host-code" dir="ltr">{code}</div>
        {phase !== 'LOBBY' && phase !== 'FINAL' && (
          <div className="sb-host-round">
            {t('sketch.roundOf', { n: game.round, total: room.settings.rounds })} · {t(PHASE_LABEL[phase])}
          </div>
        )}
        <div className="sb-host-controls">
          {timed && (
            game.paused
              ? <button className="sb-btn sb-btn-small" onClick={() => send(resumeGame)}>{t('sketch.resume')}</button>
              : <button className="sb-btn sb-btn-small" onClick={() => send(pauseGame)}>{t('sketch.pause')}</button>
          )}
          {timed && phase !== 'DRAW' && (
            <button className="sb-btn sb-btn-small sb-btn-ghost" onClick={() => send(skipPhase)}>{t('sketch.skip')}</button>
          )}
          {phase !== 'LOBBY' && phase !== 'FINAL' && (
            <button
              className="sb-btn sb-btn-small sb-btn-ghost"
              onClick={() => { if (window.confirm(t('sketch.endConfirm'))) send((r) => endGame(r)); }}
            >
              {t('sketch.endGame')}
            </button>
          )}
          <button className="sb-btn sb-btn-small sb-btn-ghost" onClick={() => setLanguage(language === 'en' ? 'he' : 'en')}>
            {language === 'en' ? 'עברית' : 'English'}
          </button>
          <button className="sb-btn sb-btn-small sb-btn-ghost" onClick={handleClose}>{t('sketch.closeRoom')}</button>
        </div>
      </header>

      {game.paused && <div className="sb-paused-banner">{t('sketch.paused')}</div>}

      {step >= 0 && (
        <div className="sb-flow">
          <StepBar mode={mode} step={step} />
          {timed && <CountdownRing seconds={seconds} total={phaseTotalSeconds(room)} paused={game.paused} />}
        </div>
      )}

      <main className="sb-host-main">
        {phase === 'LOBBY' && (
          <div className="sb-lobby">
            <div className="sb-join-card">
              <div className="sb-join-step">{t('sketch.joinAt')}</div>
              <div className="sb-join-url" dir="ltr">{url.replace(/^https?:\/\//, '')}</div>
              {qr && <img className="sb-qr" src={qr} alt={url} />}
              <div className="sb-join-code-label">{t('sketch.roomCode')}</div>
              <div className="sb-join-code" dir="ltr">{code}</div>
            </div>
            <div className="sb-lobby-side">
              <h2>{t('party.pickGame')}</h2>
              <div className="sb-modes">
                {PARTY_MODES.map((m) => (
                  <button
                    key={m}
                    className={`sb-mode ${m === mode ? 'sb-mode-on' : ''}`}
                    onClick={() => send((r) => setMode(r, m))}
                  >
                    <span className="sb-mode-icon" aria-hidden>{MODE_INFO[m].icon}</span>
                    <span className="sb-mode-name">{t(MODE_INFO[m].name)}</span>
                    <span className="sb-mode-blurb">{t(MODE_INFO[m].blurb)}</span>
                  </button>
                ))}
              </div>
              <h2>{t('sketch.howTo')}</h2>
              <ol className="sb-howto">
                {info.howTo.map((key) => <li key={key}>{t(key)}</li>)}
              </ol>
              <h2>{t('sketch.players', { n: connectedPlayers(room).length })}</h2>
              {playersByJoin(room).length === 0
                ? <p className="sb-muted">{t('sketch.waitingForPlayers')}</p>
                : <PlayerChips room={room} />}
              <h2>{t('sketch.settings')}</h2>
              <div className="sb-settings">
                {MODE_SETTINGS[mode].map((key) => (
                  <div key={key} className="sb-setting">
                    <span>{t(SETTING_LABEL[key])}</span>
                    <div className="sb-seg">
                      {SETTING_CHOICES[key].map((v) => (
                        <button
                          key={v}
                          className={`sb-seg-btn ${settingOf(room.settings, key) === v ? 'sb-seg-on' : ''}`}
                          onClick={() => setSetting(key, v)}
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <button className="sb-btn sb-btn-big" disabled={!canStart} onClick={start}>
                {canStart ? t('sketch.start') : t('sketch.needPlayers', { n: need })}
              </button>
            </div>
          </div>
        )}

        {mode === 'quips' && phase !== 'LOBBY' && phase !== 'SCORES' && phase !== 'FINAL' && (
          <QuipsHost room={room} send={send} />
        )}
        {mode === 'spy' && phase !== 'LOBBY' && phase !== 'SCORES' && phase !== 'FINAL' && (
          <SpyHost room={room} send={send} />
        )}

        {mode === 'sketch' && phase === 'DRAW' && (
          <div className="sb-stage">
            <h1 className="sb-headline">{t('sketch.host.draw')}</h1>
            <p className="sb-instruction">{t('sketch.host.drawHint')}</p>
            <PlayerChips
              room={room}
              done={(uid) => (game.roundPlayers ?? []).includes(uid) ? Boolean(room.drawings?.[roundKey(game.round)]?.[uid]) : null}
            />
            {timeUp && missingDrawings(room).length > 0 && (
              <div className="sb-waiting-box">
                <p>
                  {t('sketch.host.stillDrawing')}{' '}
                  {missingDrawings(room).map((uid) => <Who key={uid} room={room} uid={uid} />)}
                </p>
                <button className="sb-btn" onClick={() => send(skipPhase)}>{t('sketch.continueWithout')}</button>
              </div>
            )}
          </div>
        )}

        {mode === 'sketch' && (phase === 'FAKE' || phase === 'VOTE' || phase === 'READY_REVEAL' || phase === 'REVEAL') && artist && (
          <div className="sb-turn">
            <div className="sb-turn-art">
              <DrawingView key={tk ?? ''} drawing={drawing} animate={phase === 'FAKE'} />
              <div className="sb-turn-artist">
                {t('sketch.drawnByLabel')} <Who room={room} uid={artist} />
              </div>
            </div>
            <div className="sb-turn-side">
              {phase === 'FAKE' && (
                <>
                  <h1 className="sb-headline">{t('sketch.host.fake')}</h1>
                  <p className="sb-instruction">{t('sketch.host.fakeHint')}</p>
                  <PlayerChips
                    room={room}
                    done={(uid) =>
                      uid === artist || !(game.roundPlayers ?? []).includes(uid) ? null : Boolean(tk && room.fakes?.[tk]?.[uid])
                    }
                  />
                </>
              )}
              {phase === 'VOTE' && (
                <>
                  <h1 className="sb-headline">{t('sketch.host.vote')}</h1>
                  <p className="sb-instruction">{t('sketch.host.voteHint')}</p>
                  <OptionBoard room={room} options={game.options ?? []} reveal={false} />
                  <PlayerChips
                    room={room}
                    done={(uid) =>
                      uid === artist || (game.truthFinders ?? []).includes(uid) || !(game.roundPlayers ?? []).includes(uid)
                        ? null
                        : Boolean(tk && room.votes?.[tk]?.[uid])
                    }
                  />
                </>
              )}
              {phase === 'READY_REVEAL' && (
                <>
                  <h1 className="sb-headline">{t('sketch.host.readyReveal')}</h1>
                  <OptionBoard room={room} options={game.options ?? []} reveal={false} />
                  <button className="sb-btn sb-btn-big sb-btn-reveal" onClick={() => send(revealNow)}>
                    🎉 {t('sketch.revealBtn')}
                  </button>
                </>
              )}
              {phase === 'REVEAL' && (
                <>
                  <h1 className="sb-headline">{t('sketch.host.reveal')}</h1>
                  <OptionBoard room={room} options={game.options ?? []} reveal />
                  {(game.truthFinders ?? []).length > 0 && (
                    <p className="sb-muted">
                      {t('sketch.truthFinders')} {(game.truthFinders ?? []).map((u) => <Who key={u} room={room} uid={u} />)}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {phase === 'SCORES' && (
          <div className="sb-stage">
            <h1 className="sb-headline">{t('sketch.host.scores')}</h1>
            <Leaderboard room={room} />
          </div>
        )}

        {phase === 'FINAL' && (
          <div className="sb-stage">
            {(() => {
              const winner = rankedPlayers(room)[0] ?? '';
              return (
                <h1 className="sb-headline">
                  <Avatar room={room} uid={winner} className="sb-avatar-huge" /> {t('sketch.winner', { name: nameOf(room, winner) })}
                </h1>
              );
            })()}
            <Leaderboard room={room} />
            <div className="sb-row">
              <button className="sb-btn sb-btn-big" disabled={!canStart} onClick={start}>{t('sketch.playAgain')}</button>
              <button className="sb-btn sb-btn-big sb-btn-ghost" onClick={() => send((r) => backToLobby(r))}>{t('party.otherGame')}</button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
