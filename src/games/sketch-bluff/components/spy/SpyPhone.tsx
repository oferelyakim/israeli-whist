import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from '../../../../i18n/LanguageContext';
import { matchKey as textKey } from '../../engine/normalize';
import { spyWordFor } from '../../engine/spy-engine';
import { submitClue, submitVote, translateTitle } from '../../net/party-room';
import type { PartyLang, PartyRoom } from '../../types';
import { MAX_CLUE_LENGTH, SPY_CLUE_LAPS, clueKey, spyVoteKey } from '../../types';
import { Avatar, Waiting } from '../Flow';

interface PanelProps {
  code: string;
  room: PartyRoom;
  uid: string;
  lang: PartyLang;
}

/** The player's secret word, always on screen during the round. */
export function SpyWordCard({ room, uid, lang }: Omit<PanelProps, 'code'>) {
  const { t } = useTranslation();
  const word = spyWordFor(room, uid);
  if (!word) return null;
  return (
    <div className="sb-word-card">
      <div className="sb-prompt-label">{t('spy.player.yourWord')}</div>
      <div className="sb-prompt">{lang === 'he' ? word.he : word.en}</div>
      <div className="sb-muted sb-small">{t('spy.player.couldBeYou')}</div>
    </div>
  );
}

/** True if the clue gives the word away: it contains the word in either language. */
function givesItAway(clue: string, word: { en: string; he: string }): boolean {
  const c = textKey(clue);
  return [word.en, word.he].some((w) => {
    const k = textKey(w);
    return k.length > 1 && c.includes(k);
  });
}

function ClueBox({ code, room, uid, lang }: PanelProps) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const game = room.game;
  const lap = game.clueRound ?? 1;
  const word = spyWordFor(room, uid);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const original = text.trim();
    if (!original || sending) return;
    if (word && givesItAway(original, word)) {
      setError(t('spy.player.noWord'));
      return;
    }
    setSending(true);
    setError('');
    const clue = await translateTitle(original, lang, 'clue');
    try {
      await submitClue(code, clueKey(game.round, lap), uid, { en: clue.en, he: clue.he, original, at: Date.now() });
    } catch (err) {
      console.error('clue', err);
      setSending(false);
    }
  };

  return (
    <form className="sb-phone-form" onSubmit={submit}>
      <div className="sb-prompt-label">{t('spy.player.cluePrompt', { n: lap, total: SPY_CLUE_LAPS })}</div>
      <input
        className="sb-input"
        value={text}
        maxLength={MAX_CLUE_LENGTH}
        onChange={(e) => { setText(e.target.value); setError(''); }}
        placeholder={t('spy.player.placeholder')}
        dir={lang === 'he' ? 'rtl' : 'ltr'}
        autoFocus
        disabled={sending}
      />
      {error && <div className="sb-error">{error}</div>}
      <button className="sb-btn sb-btn-big" type="submit" disabled={sending || !text.trim()}>
        {sending ? t('sketch.player.translating') : t('spy.player.send')}
      </button>
    </form>
  );
}

export function SpyCluePanel(props: PanelProps) {
  const { t } = useTranslation();
  const { room, uid } = props;
  const game = room.game;
  const lap = game.clueRound ?? 1;
  const sent = Boolean(room.clues?.[clueKey(game.round, lap)]?.[uid]);
  return (
    <>
      <SpyWordCard {...props} />
      {sent ? <Waiting text={t('spy.player.clueIn')} /> : <ClueBox key={`${game.round}:${lap}`} {...props} />}
    </>
  );
}

export function SpyVotePanel(props: PanelProps) {
  const { t } = useTranslation();
  const { code, room, uid, lang } = props;
  const [sending, setSending] = useState(false);
  const game = room.game;
  const key = spyVoteKey(game.round);
  const voted = Boolean(room.votes?.[key]?.[uid]);

  const vote = (suspect: string) => {
    if (sending) return;
    setSending(true);
    submitVote(code, key, uid, suspect)
      .catch((e: unknown) => console.error('vote', e))
      .finally(() => setSending(false));
  };

  return (
    <>
      <SpyWordCard {...props} />
      {voted ? (
        <Waiting text={t('sketch.player.voted')} />
      ) : (
        <div className="sb-phone-vote">
          <div className="sb-prompt-label">{t('spy.player.votePrompt')}</div>
          {(game.roundPlayers ?? []).filter((p) => p !== uid).map((p) => {
            const clues = Array.from({ length: SPY_CLUE_LAPS }, (_, i) => room.clues?.[clueKey(game.round, i + 1)]?.[p])
              .filter((c) => c !== undefined)
              .map((c) => (lang === 'he' ? c.he : c.en));
            return (
              <button key={p} className="sb-vote-btn sb-vote-player" disabled={sending} onClick={() => vote(p)}>
                <Avatar room={room} uid={p} className="sb-avatar-big" />
                <span className="sb-vote-player-name">{room.players?.[p]?.name ?? '?'}</span>
                <span className="sb-vote-player-clues" dir={lang === 'he' ? 'rtl' : 'ltr'}>{clues.join(' · ')}</span>
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
