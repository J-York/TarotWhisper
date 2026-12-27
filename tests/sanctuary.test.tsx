import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpokenTurn } from '@/components/sanctuary/SpokenTurn';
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
