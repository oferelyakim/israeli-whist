import { useTranslation } from '../../../../i18n/LanguageContext';
import { quipById } from '../../data/quips';
import { revealNow } from '../../engine/host-engine';
import { answerFor, answeredAll, currentMatch, quipVoters } from '../../engine/quips-engine';
import type { PartyRoom, RoomUpdates } from '../../types';
import { quipKey } from '../../types';
import { Avatar, Bilingual, PlayerChips, Who } from '../Flow';

type Send = (build: (room: PartyRoom, now: number) => RoomUpdates | null) => void;

/** Quick Wits on the TV: answering, then each matchup's vote and reveal. */
export function QuipsHost({ room, send }: { room: PartyRoom; send: Send }) {
  const { t } = useTranslation();
  const game = room.game;

  if (game.phase === 'ANSWER') {
    return (
      <div className="sb-stage">
        <h1 className="sb-headline">{t('quips.host.answer')}</h1>
        <p className="sb-instruction">{t('quips.host.answerHint')}</p>
        <PlayerChips
          room={room}
          done={(uid) => ((game.roundPlayers ?? []).includes(uid) ? answeredAll(room, uid) : null)}
        />
      </div>
    );
  }

  const match = currentMatch(game);
  if (!match) return null;
  const prompt = quipById(match.promptId);
  const reveal = game.phase === 'REVEAL';
  const votes = room.votes?.[quipKey(game.round, game.turnIndex)] ?? {};
  const voters = quipVoters(game, match);
  const totalVotes = (game.reveal?.votesByOption?.a?.length ?? 0) + (game.reveal?.votesByOption?.b?.length ?? 0);

  return (
    <div className="sb-stage sb-quip">
      <div className="sb-quip-count">{t('quips.matchOf', { n: game.turnIndex + 1, total: game.matchups?.length ?? 0 })}</div>
      {prompt && <Bilingual text={prompt} className="sb-quip-prompt" />}
      <div className="sb-quip-cards">
        {(['a', 'b'] as const).map((side, i) => {
          const author = match[side];
          const answer = answerFor(room, game.round, author, game.turnIndex);
          const sideVoters = game.reveal?.votesByOption?.[side] ?? [];
          const delta = game.reveal?.deltas?.[author] ?? 0;
          const sweep = reveal && totalVotes >= 2 && sideVoters.length === totalVotes;
          return (
            <div
              key={side}
              className={`sb-quip-card ${reveal && delta > 0 ? 'sb-quip-win' : ''}`}
              style={{ animationDelay: `${i * 0.15}s` }}
            >
              {answer ? <Bilingual text={answer} /> : <div className="sb-muted">{t('quips.noAnswer')}</div>}
              {reveal && (
                <div className="sb-quip-result">
                  <Who room={room} uid={author} />
                  <span className="sb-option-voters">
                    {sideVoters.map((v) => <Avatar key={v} room={room} uid={v} className="sb-avatar-vote" />)}
                  </span>
                  {delta > 0 && <span className="sb-board-delta">+{delta}</span>}
                  {sweep && <span className="sb-badge">{t('quips.sweep')}</span>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {game.phase === 'VOTE' && (
        <>
          <p className="sb-instruction">{t('quips.host.voteHint')}</p>
          <PlayerChips room={room} done={(uid) => (voters.includes(uid) ? Boolean(votes[uid]) : null)} />
        </>
      )}
      {game.phase === 'READY_REVEAL' && (
        <>
          <h2 className="sb-headline sb-headline-small">{t('sketch.host.readyReveal')}</h2>
          <button className="sb-btn sb-btn-big sb-btn-reveal sb-btn-narrow" onClick={() => send(revealNow)}>
            🎉 {t('quips.revealBtn')}
          </button>
        </>
      )}
    </div>
  );
}
