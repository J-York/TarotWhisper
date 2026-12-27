'use client';

import { CardDeck } from '@/components/CardDeck';
import type { OracleLetterActions } from '@/components/OracleLetter';
import type { AgentMessage } from '@/hooks/useAgentChat';
import { makeSupplementaryPositions } from '@/lib/tarot/draw';
import { spreads } from '@/lib/tarot/spreads';
import { SpokenTurn } from './SpokenTurn';

interface TableProps {
  agent: AgentMessage;
  actions: OracleLetterActions;
  busy: boolean;
  canUseApi: boolean;
  autoShuffle: boolean;
  journalOpen: boolean;
  onDeckPhaseChange?: (phase: 'idle' | 'shuffling' | 'picking') => void;
  onCardPicked?: (pickedCount: number, total: number) => void;
  onInspectCard?: (card: import('@/lib/tarot/types').DrawnCard | null) => void;
}

export function SanctuaryTable({ agent, actions, busy, canUseApi, autoShuffle, journalOpen, onDeckPhaseChange, onCardPicked, onInspectCard }: TableProps) {
  const { id, spread, mode, drawnCards } = agent;
  const follow = agent.followUps.at(-1);
  const turn = follow ?? agent;
  const discard = () => follow ? actions.discardFollowUp(id, follow.id) : actions.discard(id);
  const canChange = !follow && turn.ritualStage === 'shuffle';
  const cards = follow?.additionalCards ?? drawnCards;

  if (!follow && (turn.ritualStage === 'spread' || !spread)) {
    return (
      <>
        <p className="sanctuary-speaker">占卜师</p>
        <p className="sanctuary-line">这一次，你想从哪个角度看？</p>
        <div className="table-spreads">
          {spreads.map((item) => (
            <button key={item.id} disabled={busy} title={item.description}
              onClick={() => actions.chooseSpread(id, item)}>
              {item.nameCn}
              <small>{item.positions.length} 张</small>
            </button>
          ))}
        </div>
        <div className="table-actions">
          {mode === 'self' && canUseApi && (
            <button disabled={busy} onClick={() => actions.handOver(id)}>帮我选牌阵</button>
          )}
          <button onClick={discard}>暂不抽牌</button>
        </div>
      </>
    );
  }

  if (turn.ritualStage === 'reveal') {
    const all = turn.revealedCount >= cards.length;
    return (
      <>
        <SpokenTurn key={all && !canUseApi ? 'guide' : 'reveal'} text="" paused={journalOpen}
          guide={all && !canUseApi} cards={cards.slice(0, turn.revealedCount)}
          waiting={all ? '牌都在这里了。点一张，看看它的含义。' : '我们一起把牌翻开吧。'}
          onInspectCard={onInspectCard} />
        <div className="table-actions">
          {!all ? (
            <button className="table-primary" onClick={() => follow
              ? actions.revealFollowUp(id, follow.id) : actions.reveal(id)}>翻开下一张</button>
          ) : canUseApi ? (
            <button className="table-primary" disabled={busy} onClick={() => follow
              ? actions.interpretFollowUp(id, follow.id) : actions.interpret(id)}>为我解读</button>
          ) : (
            <button className="table-choice" onClick={actions.openSettings}>配置 API 深入解读</button>
          )}
          <button onClick={discard}>结束这次抽牌</button>
        </div>
      </>
    );
  }

  const excluded = follow ? [
    ...drawnCards,
    ...agent.followUps.flatMap((fu) => fu.additionalCards),
  ].map(({ card }) => card.id) : undefined;

  return (
    <>
      <p className="sanctuary-speaker">{follow ? `补抽 ${follow.drawCount} 张` : spread?.nameCn}</p>
      {follow?.reason && <p className="table-reason">{follow.reason}</p>}
      <CardDeck
        key={turn.id}
        compact tabletop
        readerMode
        autoStart={autoShuffle && !follow}
        excludeCardIds={excluded}
        positions={follow ? makeSupplementaryPositions(follow.drawCount, 0) : spread?.positions ?? []}
        disabled={busy}
        onPhaseChange={onDeckPhaseChange}
        onCardPicked={onCardPicked}
        onComplete={(picked) => follow
          ? actions.completeFollowUpDraw(id, follow.id, picked)
          : actions.completeDraw(id, picked)}
        onQuickDraw={canUseApi && (follow || mode === 'oracle') ? () => follow
          ? actions.quickDrawFollowUp(id, follow.id) : actions.quickDraw(id) : undefined}
      />
      <div className="table-actions">
        {canChange && (
          <button onClick={() => mode === 'oracle' ? actions.changeSpread(id) : actions.backToSpreadChoice(id)}>
            换个牌阵
          </button>
        )}
        <button onClick={discard}>{follow ? '取消补牌' : '暂不抽牌'}</button>
      </div>
    </>
  );
}
