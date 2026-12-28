import { describe, expect, it } from 'vitest';

import { spokenLines } from '@/lib/agent/spokenLines';
import {
  detectLocalEmotion,
  extractHiddenEmotionTag,
  isFarewellMessage,
  stripHiddenEmotionTags,
} from '../readerEmotion';

describe('readerEmotion', () => {
  it('classifies Chinese & English user tones accurately without API calls', () => {
    expect(detectLocalEmotion('最近压力好大，晚上睡不着，感觉很焦虑无助')).toBe('comfort');
    expect(detectLocalEmotion('I feel so anxious and overwhelmed lately')).toBe('comfort');
    expect(detectLocalEmotion('好消息！我终于通过面试拿到录取了，太开心了！')).toBe('smile');
    expect(detectLocalEmotion('说得太准了，原来如此，谢谢你！')).toBe('nod');
    expect(detectLocalEmotion('我有点犹豫，不知道该不该换工作')).toBe('thinking');
    expect(
      detectLocalEmotion('其实我和他认识快三年了，最近因为异地的问题一直有些小摩擦，我想听听牌怎么看'),
    ).toBe('listening');
    expect(detectLocalEmotion('今天运势')).toBe('neutral');
  });

  it('never triggers fear or sadness just because a dark tarot card name is mentioned', () => {
    expect(detectLocalEmotion('死神逆位')).toBe('neutral');
    expect(detectLocalEmotion('高塔牌和恶魔牌')).toBe('neutral');
    expect(detectLocalEmotion('The Tower and Death card')).toBe('neutral');
  });

  it('extracts and completely strips hidden emotion markers including streaming partial tags', () => {
    const raw = '<!--emotion:comfort--> 别急，我们慢慢来看这张牌。[emotion:nod]';
    expect(extractHiddenEmotionTag(raw)).toBe('nod');
    expect(stripHiddenEmotionTags(raw)).toBe('别急，我们慢慢来看这张牌。');

    const partial = '我明白你的感受。[emotion:comf';
    expect(stripHiddenEmotionTags(partial)).toBe('我明白你的感受。');

    // spokenLines also strips both HTML comment and bracket emotion tags
    expect(spokenLines(raw).join('')).not.toContain('emotion');
    expect(spokenLines(partial).join('')).not.toContain('emotion');
  });

  it('detects explicit farewell messages without hijacking ordinary gratitude', () => {
    expect(isFarewellMessage('谢谢，今天就到这里吧，再见！')).toBe(true);
    expect(isFarewellMessage('拜拜，下次见')).toBe(true);
    expect(isFarewellMessage('Goodbye, see you next time')).toBe(true);
    expect(isFarewellMessage('说得太准了，原来如此，谢谢你！')).toBe(false);
    expect(isFarewellMessage('帮我看看感情运势')).toBe(false);
  });
});
