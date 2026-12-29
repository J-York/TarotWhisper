import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpokenTurn } from '@/components/sanctuary/SpokenTurn';
import { OracleLetter, type OracleLetterActions } from '@/components/OracleLetter';
import type { AgentMessage } from '@/hooks/useAgentChat';
import { spokenLines } from '@/lib/agent/spokenLines';
import { allCards } from '@/lib/tarot/cards';
import { spreads } from '@/lib/tarot/spreads';

vi.mock('next/image', () => ({ default: () => null }));

describe('牌桌对白', () => {
  it('保留正文，不显示模型草稿、状态指令和 Markdown 语法', () => {
    const reply = '<think>草稿</think>\n## **现在**\n1. 看看[月亮](https://example.org)。';
    expect(spokenLines(reply + '<!--ORACLE_STATE:{"action":')).toEqual(['现在', '看看月亮。']);
    expect(spokenLines(reply + '<thinking>暂未结束')).toEqual(['现在', '看看月亮。']);
    expect(spokenLines('<think>思考中')).toEqual([]);
  });

  it('没有标点的长段也能读完，不拆开 emoji，流式追加不改写前面几页', () => {
    const text = '问'.repeat(47) + '🌙' + '答'.repeat(115);
    const lines = spokenLines(text);
    expect(lines.join('')).toBe(text);
    expect(lines[0]).toMatch(/🌙$/u);
    expect(spokenLines(text + '又有新的话。').slice(0, -1)).toEqual(lines.slice(0, -1));
  });

  it('短回应和紧接的问题可以一起读，后引号留在原句', () => {
    expect(spokenLines('慢慢说。你想先聊哪件事？')).toEqual(['慢慢说。你想先聊哪件事？']);
    const quoted = '你之前说过，「我最担心的是换了工作之后反而更忙。」';
    expect(spokenLines(quoted + '是这样吗？')).toEqual([quoted, '是这样吗？']);
  });

  it('面对面牌桌只读完整解读的开篇短段', () => {
    expect(spokenLines('先缓一缓，再看清真正让你不安的是什么。\n\n愚者正位说明新的方向值得探索。', { firstParagraph: true }))
      .toEqual(['先缓一缓，再看清真正让你不安的是什么。']);
  });

  it('模型未空行分段时也只口述短开场', () => {
    const opening = '我懂你为什么在意。先把真正的顾虑记下来，再决定下一步。';
    const full = `${opening}更深的解读里，愚者正位提醒你留意新的选择。`;
    expect(spokenLines(full, { firstParagraph: true }).join('')).toBe(opening);
    expect(spokenLines('没有标点'.repeat(24), { firstParagraph: true }).join('')).toHaveLength(70);
  });
});

describe('当面对谈', () => {
  afterEach(() => vi.useRealTimers());
  const props = { text: '第一句。\n第二句。\n最后一句。', waiting: '等一等', paused: false };

  it('流式追加和打开手札都不会越过用户正在读的那句', () => {
    vi.useFakeTimers();
    const { rerender } = render(<SpokenTurn {...props} streaming />);
    fireEvent.click(screen.getByText('下一句'));
    fireEvent.click(screen.getByText(/自动/));
    const updated = { ...props, text: props.text + '\n补充。' };
    rerender(<SpokenTurn {...updated} paused />);
    act(() => vi.advanceTimersByTime(15000));
    expect(screen.getByText('第二句。')).toBeVisible();
    rerender(<SpokenTurn {...updated} />);
    act(() => vi.advanceTimersByTime(6000));
    expect(screen.getByText('最后一句。')).toBeVisible();
    fireEvent.click(screen.getByText('上一句'));
    act(() => vi.advanceTimersByTime(15000));
    expect(screen.getByText('第二句。')).toBeVisible();
  });

  it('简短口述下可打开手札查看完整解读', () => {
    const onViewFull = vi.fn();
    const opening = '先别急着做决定，我建议先把真正让你不安的条件逐一写下来。';
    const detail = '愚者正位提示你可以探索新的方向，但需要先确认现实条件。接下来结合你现在的处境逐项衡量每个选择可能带来的变化。';
    render(<SpokenTurn {...props} text={`${opening}${detail}`} summaryOnly onViewFull={onViewFull} />);

    expect(screen.getByText(opening)).toBeVisible();
    expect(screen.queryByText(detail)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '翻开手札，查看完整解读' }));
    expect(onViewFull).toHaveBeenCalledOnce();
  });

  it('流式解读完成前不显示查看全文入口', () => {
    render(<SpokenTurn {...props} text="先缓一缓。\n\n详细解读。" summaryOnly streaming onViewFull={() => {}} />);
    expect(screen.queryByRole('button', { name: '翻开手札，查看完整解读' })).not.toBeInTheDocument();
  });

  it('手札保留首轮和追问的完整解读', () => {
    const firstDetail = '首轮的完整解读会在这里保留，包括牌面之间的联系和详细建议。';
    const followUpDetail = '追问的完整回应也会在这里保留，方便之后重新打开手札细读。';
    const message: AgentMessage = {
      id: 'agent-full-reading',
      role: 'agent',
      content: `简短开场。\n\n${firstDetail}`,
      status: 'done',
      error: null,
      mode: 'oracle',
      ritualStage: null,
      revealedCount: 0,
      spread: spreads[0],
      spreadReason: '',
      drawnCards: [],
      notice: null,
      readingId: null,
      retry: null,
      followUps: [{
        id: 'follow-up-full-reading',
        question: '那接下来呢？',
        status: 'done',
        ritualStage: null,
        revealedCount: 0,
        decision: 'direct',
        drawCount: 0,
        reason: '',
        additionalCards: [],
        interpretation: `开场回应。\n\n${followUpDetail}`,
        error: null,
        notice: null,
        retry: null,
      }],
    };

    render(<OracleLetter
      message={message}
      isBusy={false}
      canUseApi={false}
      actions={{} as OracleLetterActions}
    />);

    expect(screen.getByText(firstDetail)).toBeVisible();
    expect(screen.getByText(followUpDetail)).toBeVisible();
  });

  it('未配置模型时按阵位逐张查看牌库释义', () => {
    const cards = spreads[1].positions.map((position, i) => ({
      card: allCards[i], position, isReversed: i === 1,
    }));
    render(<SpokenTurn {...props} text="" guide cards={cards} />);
    expect(screen.getByText(cards[0].card.meaning.upright)).toBeVisible();
    fireEvent.click(screen.getByText('下一张'));
    expect(screen.getByText(cards[1].card.meaning.reversed)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /未来 ·/ }));
    expect(screen.getByText(cards[2].card.meaning.upright)).toBeVisible();
  });

  it('按牌查看正逆位、跳到对应的个人解读，再把追问交给输入框', () => {
    const ask = vi.fn();
    const card = allCards.find((c) => c.nameCn === '圣杯3')!;
    const drawn = { card, position: spreads[0].positions[0], isReversed: true };
    render(<SpokenTurn {...props} text={'先从这里开始。\n圣杯三回应了你的顾虑。'} cards={[drawn]} onAskCard={ask} />);
    const button = screen.getByRole('button', { name: /圣杯3 · 逆位/ });
    fireEvent.click(button);
    expect(screen.getByText(card.meaning.reversed)).toBeVisible();
    fireEvent.click(screen.getByText('跳到解读'));
    expect(screen.getByText('圣杯三回应了你的顾虑。')).toBeVisible();
    expect(button).toHaveClass('lit');
    fireEvent.click(button);
    fireEvent.click(screen.getByText('问问这张牌'));
    expect(ask).toHaveBeenCalledWith(expect.stringContaining('圣杯3逆位'));
    expect(screen.getByText('圣杯三回应了你的顾虑。')).toBeVisible();
  });
});
