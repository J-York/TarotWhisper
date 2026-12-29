'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { CardPlate } from '@/components/CardPlate';
import { spokenLines } from '@/lib/agent/spokenLines';
import type { DrawnCard } from '@/lib/tarot/types';

interface SpokenTurnProps {
  text: string;
  waiting: string;
  cards?: DrawnCard[];
  paused: boolean;
  /** 未配置模型时，按阵位导读牌库中已有的正逆位释义。 */
  guide?: boolean;
  streaming?: boolean;
  summaryOnly?: boolean;
  onViewFull?: () => void;
  onAskCard?: (question: string) => void;
  onInspectCard?: (card: DrawnCard | null) => void;
}

// 模型可能把牌库里的「圣杯3」写成「圣杯三」。
function mentions(line: string, { card }: DrawnCard) {
  if (line.includes(card.nameCn)) return true;
  if (card.type !== 'minor' || card.number > 10) return false;
  const rank = '一二三四五六七八九十'[card.number - 1];
  return line.includes(card.nameCn.replace(/王牌|\d+$/, rank));
}

export function SpokenTurn({ text, waiting, cards = [], paused, guide, streaming, summaryOnly, onViewFull, onAskCard, onInspectCard }: SpokenTurnProps) {
  const spoken = useMemo(() => spokenLines(text), [text]);
  const summary = useMemo(() => spokenLines(text, { firstParagraph: true }), [text]);
  const lines = guide ? cards.map(({ card, isReversed }) => card.meaning[isReversed ? 'reversed' : 'upright'])
    : summaryOnly ? summary : spoken;
  const hasFullReading = summaryOnly && !guide && !streaming && spoken.length > summary.length;
  const [cursor, setCursor] = useState(0);
  const [automatic, setAutomatic] = useState(false);
  const [selected, setSelected] = useState<DrawnCard | null>(null);
  const index = Math.max(0, Math.min(cursor, lines.length - 1));
  // 重新生成会先清空同一条消息，不能沿用上一次读到的页码。
  if (cursor !== index) setCursor(index);
  const line = lines[index] || waiting;
  const hasNext = index < lines.length - 1;
  const active = guide ? cards[index] : selected ?? cards.find((card) => mentions(line, card));
  const mentionIndex = selected ? lines.findIndex((part) => mentions(part, selected)) : -1;
  const rail = useRef<HTMLDivElement>(null);

  // 十张牌的牌阵在手机上会超宽，只滚动牌列，保持对白位置不动。
  useEffect(() => {
    const row = rail.current;
    const card = row?.querySelector<HTMLElement>('.lit');
    if (!row || !card || row.scrollWidth <= row.clientWidth) return;
    row.scrollTo({
      left: card.offsetLeft - (row.clientWidth - card.offsetWidth) / 2,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }, [active]);

  // 等下一句确实到达才计时。收起手札、切回标签页时重新给足阅读时间。
  useEffect(() => {
    if (!automatic || paused || selected || !hasNext) return;
    let timer: number;
    function schedule() {
      window.clearTimeout(timer);
      if (!document.hidden) {
        timer = window.setTimeout(() => setCursor(index + 1), 1400 + line.length * 235);
      }
    }
    schedule();
    document.addEventListener('visibilitychange', schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', schedule);
    };
  }, [index, line, hasNext, paused, selected, automatic]);

  function step(delta: number) {
    setAutomatic(false);
    setCursor(index + delta);
  }

  return (
    <>
      {cards.length > 0 && (
        <div ref={rail} className="table-cards" role="group" aria-label="桌上的牌，点按查看牌义">
          {cards.map((drawn, order) => (
            <button key={drawn.card.id} type="button"
              aria-pressed={drawn === (guide ? active : selected)}
              aria-label={`${drawn.position.nameCn} · ${drawn.card.nameCn} · ${drawn.isReversed ? '逆位' : '正位'}`}
              className={drawn === active ? 'lit' : ''}
              onClick={() => {
                if (guide) {
                  setAutomatic(false);
                  setCursor(order);
                  onInspectCard?.(drawn);
                } else {
                  const nextSelected = drawn === selected ? null : drawn;
                  setSelected(nextSelected);
                  onInspectCard?.(nextSelected);
                }
              }}>
              <span className="dealt-card" style={{ animationDelay: `${Math.min(order, 6) * 85}ms` }}>
                <CardPlate card={drawn.card} isReversed={drawn.isReversed} sizes="72px" decorative />
              </span>
            </button>
          ))}
        </div>
      )}
      <p className="sanctuary-speaker">
        {active ? `${active.position.nameCn} · ${active.card.nameCn}${active.isReversed ? '逆位' : '正位'}` : '占卜师'}
      </p>
      <div aria-live="polite" aria-atomic="true">
        <p key={selected?.card.id ?? index} className="sanctuary-line">
          {selected ? selected.card.meaning[selected.isReversed ? 'reversed' : 'upright'] : line}
          {!selected && streaming && !hasNext && <span aria-hidden className="speaking-dot" />}
        </p>
      </div>
      {hasFullReading && onViewFull && (
        <div className="table-actions">
          <button type="button" className="table-choice" onClick={onViewFull}>
            翻开手札，查看完整解读
          </button>
        </div>
      )}
      {selected ? (
        <div className="table-actions">
          <button onClick={() => setSelected(null)}>回到对话</button>
          {mentionIndex >= 0 && mentionIndex !== index && (
            <button onClick={() => {
              setAutomatic(false);
              setCursor(mentionIndex);
              setSelected(null);
            }}>跳到解读</button>
          )}
          {onAskCard && (
            <button className="table-choice" onClick={() => {
              onAskCard(`「${selected.position.nameCn}」的${selected.card.nameCn}${selected.isReversed ? '逆位' : '正位'}，具体在提醒我什么？`);
              setSelected(null);
            }}>问问这张牌</button>
          )}
        </div>
      ) : lines.length > 1 && (
        <div className="line-controls" role="group" aria-label="对白进度">
          <button disabled={!index} onClick={() => step(-1)}>{guide ? '上一张' : '上一句'}</button>
          <span>{index + 1} / {lines.length}{streaming && '+'}</span>
          <button disabled={!hasNext} onClick={() => step(1)}>{guide ? '下一张' : '下一句'}</button>
          <button aria-pressed={automatic && (hasNext || streaming)} disabled={!hasNext && !streaming}
            onClick={() => setAutomatic(!automatic)}>
            {automatic && (hasNext || streaming) ? 'Ⅱ 暂停' : '▷ 自动'}
          </button>
        </div>
      )}
    </>
  );
}
