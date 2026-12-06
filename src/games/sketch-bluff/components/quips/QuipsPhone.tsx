import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from '../../../../i18n/LanguageContext';
import { quipById } from '../../data/quips';
import { answerFor, currentMatch, myMatchups } from '../../engine/quips-engine';
import { submitAnswer, submitVote, translateTitle } from '../../net/party-room';
import type { PartyLang, PartyRoom } from '../../types';
import { MAX_ANSWER_LENGTH, quipKey } from '../../types';
import { Waiting } from '../Flow';

interface PanelProps {
  code: string;
  room: PartyRoom;
  uid: string;
  lang: PartyLang;
}

/** One prompt to answer. Keyed by matchup index so the box empties between the two prompts. */
function AnswerBox({ code, room, uid, lang, index, n, total }: PanelProps & { index: number; n: number; total: number }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const match = room.game.matchups?.[index];
  const prompt = match ? quipById(match.promptId) : undefined;
  if (!prompt) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const original = text.trim();
    if (!original || sending) return;
    setSending(true);
    const answer = await translateTitle(original, lang, 'answer', prompt.en);
    try {
      await submitAnswer(code, room.game.round, uid, index, { en: answer.en, he: answer.he, original, at: Date.now() });
    } catch (err) {
      console.error('answer', err);
      setSending(false);
    }
  };

  return (
    <form className="sb-phone-form" onSubmit={submit}>
      <div className="sb-prompt-label">{t('quips.player.promptOf', { n, total })}</div>
      <div className="sb-prompt">{lang === 'he' ? prompt.he : prompt.en}</div>
      <input
        className="sb-input"
        value={text}
        maxLength={MAX_ANSWER_LENGTH}
        onChange={(e) => setText(e.target.value)}
        placeholder={t('quips.player.placeholder')}
        dir={lang === 'he' ? 'rtl' : 'ltr'}
        autoFocus
        disabled={sending}
      />
      <button className="sb-btn sb-btn-big" type="submit" disabled={sending || !text.trim()}>
        {sending ? t('sketch.player.translating') : t('quips.player.send')}
      </button>
    </form>
  );
}

export function QuipsAnswerPanel(props: PanelProps) {
  const { t } = useTranslation();
  const { room, uid } = props;
  const mine = myMatchups(room.game, uid);
  const next = mine.findIndex((i) => !answerFor(room, room.game.round, uid, i));
  if (next < 0) return <Waiting text={t('quips.player.allIn')} />;
  return <AnswerBox key={mine[next]} {...props} index={mine[next]} n={next + 1} total={mine.length} />;
}

export function QuipsVotePanel({ code, room, uid, lang }: PanelProps) {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const game = room.game;
  const match = currentMatch(game);
  if (!match) return null;
  if (match.a === uid || match.b === uid) return <Waiting text={t('quips.player.yours')} />;
  const key = quipKey(game.round, game.turnIndex);
  if (room.votes?.[key]?.[uid]) return <Waiting text={t('sketch.player.voted')} />;

  const vote = (side: 'a' | 'b') => {
    if (sending) return;
    setSending(true);
    submitVote(code, key, uid, side)
      .catch((e: unknown) => console.error('vote', e))
      .finally(() => setSending(false));
  };

  return (
    <div className="sb-phone-vote">
      <div className="sb-prompt-label">{t('quips.player.votePrompt')}</div>
      {(['a', 'b'] as const).map((side) => {
        const answer = answerFor(room, game.round, match[side], game.turnIndex);
        if (!answer) return null;
        return (
          <button key={side} className="sb-vote-btn" disabled={sending} onClick={() => vote(side)} dir={lang === 'he' ? 'rtl' : 'ltr'}>
            {lang === 'he' ? answer.he : answer.en}
          </button>
        );
      })}
    </div>
  );
}
