import { describe, it, expect } from 'vitest';
import {
  ORACLE_STARTERS,
  getReaderOpening,
  buildOracleConsultationMessages,
  stripOracleDirectiveForDisplay,
  parseOracleDialogueResponse,
} from '@/lib/agent/oracleDialogue';
import {
  getPositionGuideWhisper,
  getCardPickWhisper,
} from '@/lib/agent/cardWhispers';
import {
  buildInterpretationPrompt,
  buildFollowUpDecidePrompt,
  buildFollowUpDirectPrompt,
  buildFollowUpWithExtrasPrompt,
} from '@/lib/api/prompts';
import { spreads, getSpreadById } from '@/lib/tarot/spreads';
import type { DrawnCard, SpreadPosition, TarotCard } from '@/lib/tarot/types';

function makeCard(overrides: Partial<TarotCard> = {}): TarotCard {
  return {
    id: 'test-card',
    name: 'The Fool',
    nameCn: '愚者',
    type: 'major',
    number: 0,
    image: '/cards/fool.jpg',
    keywords: {
      upright: ['开始', '自由', '信任'],
      reversed: ['鲁莽', '迟疑', '盲目'],
    },
    meaning: {
      upright: '新的旅程即将展开。',
      reversed: '脚步有些迟疑，需要停下看清。',
    },
    ...overrides,
  };
}

function makePosition(overrides: Partial<SpreadPosition> = {}): SpreadPosition {
  return {
    id: 'pos-1',
    name: 'Present',
    nameCn: '当下',
    description: '此刻的核心状态与处境',
    ...overrides,
  };
}

describe('oracleDialogue: starters & reader opening', () => {
  it('provides 4 natural face-to-face starters', () => {
    expect(ORACLE_STARTERS).toHaveLength(4);
    expect(ORACLE_STARTERS.map((s) => s.label)).toEqual([
      '心里很乱',
      '一段关系',
      '面临抉择',
      '工作方向',
    ]);
    for (const starter of ORACLE_STARTERS) {
      expect(starter.prompt.trim().length).toBeGreaterThan(8);
    }
  });

  it('returns deterministic safe default when date is omitted', () => {
    const first = getReaderOpening();
    const second = getReaderOpening(undefined);
    expect(first).toEqual(second);
    expect(first.timeLabel).toBeTruthy();
    expect(first.greeting).toBeTruthy();
    expect(first.subtext).toBeTruthy();
  });

  it('adapts opening to time of day when date is provided', () => {
    const lateNight = getReaderOpening(new Date(2026, 0, 1, 2, 0));
    const morning = getReaderOpening(new Date(2026, 0, 1, 9, 0));
    const afternoon = getReaderOpening(new Date(2026, 0, 1, 15, 0));
    const evening = getReaderOpening(new Date(2026, 0, 1, 21, 0));

    const labels = new Set([
      lateNight.timeLabel,
      morning.timeLabel,
      afternoon.timeLabel,
      evening.timeLabel,
    ]);
    expect(labels.size).toBe(4);
  });
});

describe('stripOracleDirectiveForDisplay', () => {
  it('strips complete ORACLE_STATE blocks', () => {
    const raw =
      '夜色很静，可以先和我说说你最在意哪一件事。\n<!--ORACLE_STATE:{"action":"clarify","suggestions":["工作","感情"]}-->';
    expect(stripOracleDirectiveForDisplay(raw)).toBe(
      '夜色很静，可以先和我说说你最在意哪一件事。',
    );
  });

  it('strips trailing partial prefixes (<, <!, <!--, <!--ORACLE...)', () => {
    expect(stripOracleDirectiveForDisplay('先坐下来歇口气\n<')).toBe('先坐下来歇口气');
    expect(stripOracleDirectiveForDisplay('先坐下来歇口气\n<!')).toBe('先坐下来歇口气');
    expect(stripOracleDirectiveForDisplay('先坐下来歇口气\n<!--')).toBe('先坐下来歇口气');
    expect(stripOracleDirectiveForDisplay('先坐下来歇口气\n<!--ORACLE')).toBe(
      '先坐下来歇口气',
    );
    expect(
      stripOracleDirectiveForDisplay(
        '先坐下来歇口气\n<!--ORACLE_STATE:{"action":"clarify","suggestions":["a<b"',
      ),
    ).toBe('先坐下来歇口气');
  });

  it('preserves <think>...</think> blocks and normal < characters intact', () => {
    const withThink =
      '<think>\n他在犹豫情感与现实之间的平衡\n</think>\n\n我听出你心里有拉扯，能说说最让你放不下的是什么吗？\n<!--ORACLE_STATE:{"action":"clarify","suggestions":["放不下回忆"]}-->';
    expect(stripOracleDirectiveForDisplay(withThink)).toBe(
      '<think>\n他在犹豫情感与现实之间的平衡\n</think>\n\n我听出你心里有拉扯，能说说最让你放不下的是什么吗？',
    );

    const partialWithThink =
      '<think>思考中</think>\n\n先别急，1 < 2 也没关系\n<!--';
    expect(stripOracleDirectiveForDisplay(partialWithThink)).toBe(
      '<think>思考中</think>\n\n先别急，1 < 2 也没关系',
    );

    expect(stripOracleDirectiveForDisplay('a < b 很正常')).toBe('a < b 很正常');
  });
});

describe('parseOracleDialogueResponse', () => {
  it('parses clarify response and sanitizes suggestions (max 3, trimmed, <= 28 chars)', () => {
    const raw =
      '听起来你最近一直在硬撑。\n<!--ORACLE_STATE:{"action":"clarify","suggestions":["  其实我对这段关系没底  ","","我想知道要不要换一份全新的工作还是继续熬着等待转机呢","第三条建议"]}-->';
    const result = parseOracleDialogueResponse(raw, '我好累');
    expect(result.action).toBe('clarify');
    expect(result.reply).toBe('听起来你最近一直在硬撑。');
    expect(result.suggestions).toHaveLength(3);
    expect(result.suggestions[0]).toBe('其实我对这段关系没底');
    expect(result.suggestions[1].length).toBeLessThanOrEqual(28);
    expect(result.suggestions[2]).toBe('第三条建议');
  });

  it('parses propose_spread response with valid spreadId', () => {
    const raw =
      '你的问题已经很清楚了，我们来看看两条路各自的风景。\n<!--ORACLE_STATE:{"action":"propose_spread","spreadId":"two-options","question":"留下继续深耕还是接受新邀约？","reason":"用二择一牌阵摊开两条路的过程与结果。"}-->';
    const result = parseOracleDialogueResponse(raw);
    expect(result).toEqual({
      reply: '你的问题已经很清楚了，我们来看看两条路各自的风景。',
      action: 'propose_spread',
      suggestions: [],
      spreadId: 'two-options',
      question: '留下继续深耕还是接受新邀约？',
      reason: '用二择一牌阵摊开两条路的过程与结果。',
    });
  });

  it('falls back to three-card when spreadId is invalid', () => {
    const raw =
      '我们来抽牌吧。\n<!--ORACLE_STATE:{"action":"propose_spread","spreadId":"unknown-spread","question":"最近运势如何？","reason":"看清近况"}-->';
    const result = parseOracleDialogueResponse(raw);
    expect(result.action).toBe('propose_spread');
    expect(result.spreadId).toBe('three-card');
    expect(result.question).toBe('最近运势如何？');
    expect(result.reason).toBe('看清近况');
  });

  it('uses the last ORACLE_STATE directive when multiple exist', () => {
    const raw =
      '初版\n<!--ORACLE_STATE:{"action":"clarify","suggestions":["旧建议"]}-->\n更新版。\n<!--ORACLE_STATE:{"action":"propose_spread","spreadId":"relationship","question":"我们之间怎么了？","reason":"看看双方的感受与阻隔。"}-->';
    const result = parseOracleDialogueResponse(raw);
    expect(result.action).toBe('propose_spread');
    expect(result.spreadId).toBe('relationship');
  });

  it('falls back to trailing bare JSON containing action or spreadId', () => {
    const raw =
      '好，那我们就用这副牌阵来照一照这段关系。\n{"action":"propose_spread","spreadId":"relationship","question":"我和他还能走下去吗？","reason":"关系牌阵能看清彼此感受。"}';
    const result = parseOracleDialogueResponse(raw);
    expect(result.action).toBe('propose_spread');
    expect(result.spreadId).toBe('relationship');
    expect(result.question).toBe('我和他还能走下去吗？');
    expect(result.reply).toBe('好，那我们就用这副牌阵来照一照这段关系。');
  });

  it('handles missing directive gracefully and uses fallbackQuestion when proposing', () => {
    const noDirective = parseOracleDialogueResponse('能再和我说说你最担心的事吗？');
    expect(noDirective.action).toBe('clarify');
    expect(noDirective.suggestions).toEqual([]);
    expect(noDirective.reply).toBe('能再和我说说你最担心的事吗？');

    const emptyTextPropose = parseOracleDialogueResponse(
      '<!--ORACLE_STATE:{"action":"propose_spread","spreadId":"single"}-->',
      '今天我该留意什么？',
    );
    expect(emptyTextPropose.action).toBe('propose_spread');
    expect(emptyTextPropose.spreadId).toBe('single');
    expect(emptyTextPropose.question).toBe('今天我该留意什么？');
    expect(emptyTextPropose.reason?.length ?? 0).toBeGreaterThan(0);
    expect(emptyTextPropose.reply.length).toBeGreaterThan(0);
  });
});

describe('buildOracleConsultationMessages', () => {
  it('includes system prompt with all 6 spreads and maps user/reader turns', () => {
    const messages = buildOracleConsultationMessages([
      { role: 'user', content: '最近好迷茫' },
      { role: 'reader', content: '<think>分析中</think>\n\n是指工作还是生活呢？' },
      { role: 'user', content: '工作上要不要辞职' },
    ]);

    expect(messages[0].role).toBe('system');
    expect(messages[0].content).toContain('每次回复控制在 2–4 句、约 60–160 个汉字');
    expect(buildOracleConsultationMessages([], { spokenSummary: true })[0].content)
      .toContain('每次口头回复控制在 1–2 句、约 30–70 个汉字');
    for (const s of spreads) {
      expect(messages[0].content).toContain(`"${s.id}"`);
      expect(messages[0].content).toContain(s.nameCn);
    }

    expect(messages.slice(1)).toEqual([
      { role: 'user', content: '最近好迷茫' },
      { role: 'assistant', content: '是指工作还是生活呢？' },
      { role: 'user', content: '工作上要不要辞职' },
    ]);
  });

  it('adds converge instruction and synthetic user turn when forcePropose ends on reader', () => {
    const messages = buildOracleConsultationMessages(
      [
        { role: 'user', content: '我想聊聊工作' },
        { role: 'reader', content: '具体卡在哪个选择上？' },
      ],
      { forcePropose: true },
    );

    expect(messages[0].content).toContain('propose_spread');
    expect(messages[0].content).toContain('收敛');
    expect(messages[messages.length - 1].role).toBe('user');
  });
});

describe('cardWhispers', () => {
  it('generates position guide whispers for single, start, middle, and final positions', () => {
    const pos1 = makePosition({ nameCn: '过去', description: '影响当下的过往' });
    const pos2 = makePosition({ nameCn: '现在', description: '眼前的处境' });
    const pos3 = makePosition({ nameCn: '未来', description: '接下来的趋势' });

    expect(getPositionGuideWhisper(pos1, 0, 1)).toContain('过去');
    expect(getPositionGuideWhisper(pos1, 0, 3)).toContain('第一处');
    expect(getPositionGuideWhisper(pos2, 1, 3)).toContain('现在');
    expect(getPositionGuideWhisper(pos3, 2, 3)).toContain('最后一张');
  });

  it('generates tailored whispers for major, all 4 minor suits, upright/reversed, and completion', () => {
    const pos = makePosition({ nameCn: '当下' });
    const cases: Array<{ card: TarotCard; isReversed: boolean; expectedToken: string }> = [
      { card: makeCard({ type: 'major', nameCn: '隐士' }), isReversed: false, expectedToken: '大阿卡纳' },
      { card: makeCard({ type: 'major', nameCn: '隐士' }), isReversed: true, expectedToken: '逆位' },
      { card: makeCard({ type: 'minor', suit: 'wands', nameCn: '权杖三' }), isReversed: false, expectedToken: '权杖' },
      { card: makeCard({ type: 'minor', suit: 'cups', nameCn: '圣杯二' }), isReversed: true, expectedToken: '圣杯' },
      { card: makeCard({ type: 'minor', suit: 'swords', nameCn: '宝剑首牌' }), isReversed: false, expectedToken: '宝剑' },
      { card: makeCard({ type: 'minor', suit: 'pentacles', nameCn: '星币六' }), isReversed: true, expectedToken: '星币' },
    ];

    for (const c of cases) {
      const drawn: DrawnCard = { card: c.card, isReversed: c.isReversed, position: pos };
      const whisper = getCardPickWhisper(drawn, 0, 3);
      expect(whisper).toContain(c.card.nameCn);
      expect(whisper).toContain(c.expectedToken);
      expect(whisper).not.toContain('全部展开');
    }

    const finalDrawn: DrawnCard = {
      card: makeCard({ type: 'minor', suit: 'cups', nameCn: '圣杯十' }),
      isReversed: false,
      position: pos,
    };
    const finalWhisper = getCardPickWhisper(finalDrawn, 2, 3);
    expect(finalWhisper).toContain('全部展开');
  });
});

describe('prompts dialogue options', () => {
  const spread = getSpreadById('three-card')!;
  const drawn: DrawnCard[] = [
    { card: makeCard(), isReversed: false, position: spread.positions[0] },
  ];

  it('is backward compatible when options are omitted', () => {
    const plain = buildInterpretationPrompt('我该如何选择', spread, drawn);
    expect(plain).not.toContain('抽牌前的对谈');
    expect(plain).not.toContain('面对面解牌口吻');
  });

  it('injects consultationContext and faceToFace voice across interpretation & follow-up prompts', () => {
    const interp = buildInterpretationPrompt('我该如何选择', spread, drawn, {
      consultationContext: '问卜者：其实我担心换工作后收入不稳定',
      faceToFace: true,
    });
    expect(interp).toContain('## 抽牌前的对谈');
    expect(interp).toContain('担心换工作后收入不稳定');
    expect(interp).toContain('面对面解牌口吻');
    expect(interp).toContain('第一段用一两句短话（约 40 字）');

    const summary = buildInterpretationPrompt('我该如何选择', spread, drawn, {
      consultationContext: '问卜者：其实我担心换工作后收入不稳定',
      faceToFace: true,
      spokenSummary: true,
    });
    expect(summary).toContain('开头单独写一段');
    expect(summary).toContain('完整、深入的牌面解读');

    const decide = buildFollowUpDecidePrompt(
      '原问题',
      spread,
      drawn,
      '初版解读',
      '那下个月呢？',
      { consultationContext: '前情对谈', faceToFace: true },
    );
    expect(decide).toContain('## 抽牌前的对谈');
    expect(decide).toContain('司牌者当面开口');

    const direct = buildFollowUpDirectPrompt(
      '原问题',
      spread,
      drawn,
      '初版解读',
      '那下个月呢？',
      { consultationContext: '前情对谈', faceToFace: true },
    );
    expect(direct).toContain('## 抽牌前的对谈');
    expect(direct).toContain('面对面回应口吻');
    expect(direct).toContain('第一句直接回应这次追问');

    const summaryFollowUp = buildFollowUpDirectPrompt(
      '原问题', spread, drawn, '初版解读', '那下个月呢？',
      { faceToFace: true, spokenSummary: true },
    );
    expect(summaryFollowUp).toContain('开篇用约 30–60 字单独成段');

    const extras = buildFollowUpWithExtrasPrompt(
      '原问题',
      spread,
      drawn,
      '初版解读',
      '那下个月呢？',
      drawn,
      { consultationContext: '前情对谈', faceToFace: true },
    );
    expect(extras).toContain('## 抽牌前的对谈');
    expect(extras).toContain('面对面回应口吻');
    expect(buildFollowUpWithExtrasPrompt(
      '原问题', spread, drawn, '初版解读', '那下个月呢？', drawn,
      { faceToFace: true, spokenSummary: true },
    )).toContain('开篇用约 30–60 字单独成段');
  });
});
