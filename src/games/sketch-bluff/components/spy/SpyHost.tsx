import { useTranslation } from '../../../../i18n/LanguageContext';
import { revealNow } from '../../engine/host-engine';
import { spyCaught, spyWords } from '../../engine/spy-engine';
import type { PartyRoom, RoomUpdates } from '../../types';
import { SPY_CLUE_LAPS, clueKey, spyVoteKey } from '../../types';
import { Avatar, Bilingual, PlayerChips, Who } from '../Flow';

type Send = (build: (room: PartyRoom, now: number) => RoomUpdates | null) => void;

/** Every player's clues so far. The lap being typed stays hidden (✓ only) until it closes. */
function ClueBoard({ room, showCurrent }: { room: PartyRoom; showCurrent: boolean }) {
  const game = room.game;
  const lapNow = game.clueRound ?? 1;
  const votes = game.reveal?.votesByOption ?? {};
  const laps = Array.from({ length: SPY_CLUE_LAPS }, (_, i) => i + 1);
  return (
    <div className="sb-clues">
      {(game.roundPlayers ?? []).map((uid) => (
        <div key={uid} className={`sb-clue-row ${game.phase === 'REVEAL' && uid === game.spyUid ? 'sb-clue-spy' : ''}`}>
          <Who room={room} uid={uid} />
          {laps.map((lap) => {
            const clue = room.clues?.[clueKey(game.round, lap)]?.[uid];
            const hidden = game.phase === 'CLUE' && lap === lapNow && !showCurrent;
            if (game.phase === 'CLUE' && lap > lapNow) return <span key={lap} className="sb-clue sb-clue-empty" />;
            if (!clue) return <span key={lap} className="sb-clue sb-clue-empty">…</span>;
            if (hidden) return <span key={lap} className="sb-clue sb-clue-hidden">✓</span>;
            return <Bilingual key={lap} text={clue} className="sb-clue" />;
          })}
          {game.phase === 'REVEAL' && (
            <span className="sb-option-voters">
              {(votes[uid] ?? []).map((v) => <Avatar key={v} room={room} uid={v} className="sb-avatar-vote" />)}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/** Odd One Out on the TV. */
export function SpyHost({ room, send }: { room: PartyRoom; send: Send }) {
  const { t } = useTranslation();
  const game = room.game;
  const words = spyWords(game);
  const spy = game.spyUid;
  const caught = spy && game.reveal ? spyCaught(game.reveal.votesByOption ?? {}, spy) : false;

  return (
    <div className="sb-stage sb-spy">
      {game.phase === 'CLUE' && (
        <>
          <h1 className="sb-headline">{t('spy.host.clue', { n: game.clueRound ?? 1, total: SPY_CLUE_LAPS })}</h1>
          <p className="sb-instruction">{t('spy.host.clueHint')}</p>
        </>
      )}
      {game.phase === 'VOTE' && (
        <>
          <h1 className="sb-headline">{t('spy.host.vote')}</h1>
          <p className="sb-instruction">{t('spy.host.voteHint')}</p>
        </>
      )}
      {game.phase === 'READY_REVEAL' && <h1 className="sb-headline">{t('sketch.host.readyReveal')}</h1>}
      {game.phase === 'REVEAL' && spy && (
        <div className="sb-spy-reveal">
          <h1 className="sb-headline">
            {caught ? t('spy.caught') : t('spy.escaped')} <Who room={room} uid={spy} />
          </h1>
          {words && (
            <div className="sb-spy-words">
              <div className="sb-spy-word">
                <div className="sb-prompt-label">{t('spy.everyoneHad')}</div>
                <Bilingual text={words.common} />
              </div>
              <div className="sb-spy-word sb-spy-word-odd">
                <div className="sb-prompt-label">{t('spy.oddHad')}</div>
                <Bilingual text={words.odd} />
              </div>
            </div>
          )}
        </div>
      )}

      <ClueBoard room={room} showCurrent={false} />

      {game.phase === 'CLUE' && (
        <PlayerChips
          room={room}
          done={(uid) =>
            (game.roundPlayers ?? []).includes(uid)
              ? Boolean(room.clues?.[clueKey(game.round, game.clueRound ?? 1)]?.[uid])
              : null
          }
        />
      )}
      {game.phase === 'VOTE' && (
        <PlayerChips
          room={room}
          done={(uid) => ((game.roundPlayers ?? []).includes(uid) ? Boolean(room.votes?.[spyVoteKey(game.round)]?.[uid]) : null)}
        />
      )}
      {game.phase === 'READY_REVEAL' && (
        <button className="sb-btn sb-btn-big sb-btn-reveal sb-btn-narrow" onClick={() => send(revealNow)}>
          🕵️ {t('spy.revealBtn')}
        </button>
      )}
    </div>
  );
}
