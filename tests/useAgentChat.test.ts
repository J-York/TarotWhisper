import { describe, it, expect, beforeEach, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import {
  useAgentChat,
  collectConsultationHistory,
  formatConsultationContext,
  type ChatMessage,
} from '@/hooks/useAgentChat';
import * as agentTurn from '@/lib/agent/agentTurn';
import { drawCardsForSpread } from '@/lib/tarot/draw';
import { getSpreadById } from '@/lib/tarot/spreads';
import { LLMError } from '@/lib/api/errors';
import type { ApiConfig } from '@/lib/tarot/types';

vi.mock('@/lib/agent/agentTurn', () => ({
  chooseSpreadForQuestion: vi.fn(),
  decideFollowUp: vi.fn(),
  rerunAgentInterpretation: vi.fn(),
  rerunFollowUpInterpretation: vi.fn(),
  streamFollowUpInterpretation: vi.fn(),
  streamOracleConsultation: vi.fn(),
}));

const apiConfig: ApiConfig = {
  endpoint: 'https://api.example.com/v1/chat/completions',
  apiKey: 'sk-test-key',
  model: 'test-model',
};

describe('useAgentChat 司牌对谈状态机', () => {
  const mockedStreamConsultation = vi.mocked(agentTurn.streamOracleConsultation);
  const mockedRerunInterpretation = vi.mocked(agentTurn.rerunAgentInterpretation);
  const mockedDecideFollowUp = vi.mocked(agentTurn.decideFollowUp);
  const mockedStreamFollowUp = vi.mocked(agentTurn.streamFollowUpInterpretation);
  const mockedRerunFollowUp = vi.mocked(agentTurn.rerunFollowUpInterpretation);

  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    const { result, unmount } = renderHook(() => useAgentChat());
    act(() => {
      result.current.reset();
    });
    unmount();
  });

  it('沉浸式页面将短口述选项传到司牌对谈', async () => {
    mockedStreamConsultation.mockResolvedValueOnce({
      reply: '我会陪你先理清这件事。',
      action: 'clarify',
      suggestions: ['工作', '关系'],
      spread: null,
      truncated: false,
      usingFallback: false,
    });
    const { result } = renderHook(() => useAgentChat({ faceToFace: true }));

    await act(async () => {
      await result.current.sendConsultation('我最近心里很乱', apiConfig);
    });

    expect(mockedStreamConsultation.mock.calls[0][0]).toMatchObject({ spokenSummary: true });
  });

  it('collectConsultationHistory 与 formatConsultationContext 只收集最近 Agent 边界之后的对话并剥离思考块', () => {
    const messages: ChatMessage[] = [
      { id: 'u0', role: 'user', content: '上一轮问题' },
      {
        id: 'a0',
        role: 'agent',
        content: '上一轮解读',
        status: 'done',
        error: null,
        mode: 'oracle',
        ritualStage: null,
        revealedCount: 1,
        spread: getSpreadById('single')!,
        spreadReason: '',
        drawnCards: [],
        notice: null,
        readingId: 'read-0',
        retry: null,
        followUps: [],
      },
      { id: 'u1', role: 'user', content: '我最近心里很乱' },
      {
        id: 'r1',
        role: 'reader',
        content: '<think>先安抚情绪</think>能说说最让你沉重的是哪件事吗？',
        status: 'done',
        suggestions: ['主要是工作', '其实是感情'],
        error: null,
        notice: null,
        retry: null,
      },
      {
        id: 'r2',
        role: 'reader',
        content: '失败的草稿',
        status: 'error',
        suggestions: [],
        error: '网络错误',
        notice: null,
        retry: null,
      },
      { id: 'u2', role: 'user', content: '其实是和另一半的关系' },
    ];

    const history = collectConsultationHistory(messages);
    expect(history).toEqual([
      { role: 'user', content: '我最近心里很乱' },
      {
        role: 'reader',
        content: '<think>先安抚情绪</think>能说说最让你沉重的是哪件事吗？',
      },
      { role: 'user', content: '其实是和另一半的关系' },
    ]);

    const context = formatConsultationContext(history);
    expect(context).toBe(
      '问卜者：我最近心里很乱\n司牌者：能说说最让你沉重的是哪件事吗？\n问卜者：其实是和另一半的关系',
    );
  });

  it('完整对谈流：clarify -> propose_spread -> acceptSpreadProposal -> completeRitualDraw -> 自动解牌与追问透传上下文', async () => {
    const threeCard = getSpreadById('three-card')!;

    // 第一轮：clarify，验证 onContent 接收完整展示文本并直接覆盖而非拼接
    mockedStreamConsultation.mockImplementationOnce(async ({ callbacks }) => {
      callbacks?.onContent?.('我听见了');
      callbacks?.onContent?.('我听见你心里有些起伏，能说说最牵挂哪件事吗？');
      return {
        reply: '我听见你心里有些起伏，能说说最牵挂哪件事吗？',
        action: 'clarify',
        suggestions: ['工作上的选择', '一段关系'],
        spread: null,
        truncated: false,
        usingFallback: false,
      };
    });

    const { result } = renderHook(() => useAgentChat());

    await act(async () => {
      await result.current.sendConsultation('最近心里很乱', apiConfig);
    });

    expect(result.current.messages).toHaveLength(2);
    expect(mockedStreamConsultation.mock.calls[0][0]).toMatchObject({ spokenSummary: false });
    const [u1, r1] = result.current.messages;
    expect(u1).toMatchObject({ role: 'user', content: '最近心里很乱' });
    expect(r1).toMatchObject({
      role: 'reader',
      status: 'done',
      content: '我听见你心里有些起伏，能说说最牵挂哪件事吗？',
      suggestions: ['工作上的选择', '一段关系'],
    });

    // 第二轮：propose_spread，追加 proposal 态的 AgentMessage
    mockedStreamConsultation.mockImplementationOnce(async ({ history, callbacks }) => {
      expect(history).toEqual([
        { role: 'user', content: '最近心里很乱' },
        { role: 'reader', content: '我听见你心里有些起伏，能说说最牵挂哪件事吗？' },
        { role: 'user', content: '我和伴侣最近沟通很卡，不知道未来会怎样' },
      ]);
      callbacks?.onContent?.('我们用三张牌看看这段关系的流动吧。');
      return {
        reply: '我们用三张牌看看这段关系的流动吧。',
        action: 'propose_spread',
        suggestions: [],
        spreadId: 'three-card',
        spread: threeCard,
        question: '这段关系过去、现在与未来的走向如何？',
        reason: '顺着时间线看清你们之间卡住的位置。',
        truncated: false,
        usingFallback: false,
      };
    });

    await act(async () => {
      await result.current.sendConsultation(
        '我和伴侣最近沟通很卡，不知道未来会怎样',
        apiConfig,
      );
    });

    expect(result.current.messages).toHaveLength(5);
    const reader2 = result.current.messages[3];
    const proposalAgent = result.current.messages[4];
    expect(reader2).toMatchObject({
      role: 'reader',
      status: 'done',
      suggestions: [],
    });
    expect(proposalAgent).toMatchObject({
      role: 'agent',
      mode: 'oracle',
      status: 'ritual',
      ritualStage: 'proposal',
      spread: threeCard,
      spreadReason: '顺着时间线看清你们之间卡住的位置。',
      resolvedQuestion: '这段关系过去、现在与未来的走向如何？',
    });
    if (proposalAgent.role !== 'agent') throw new Error('expected agent message');
    expect(proposalAgent.consultationContext).toContain('问卜者：最近心里很乱');
    expect(proposalAgent.consultationContext).toContain('司牌者：我们用三张牌看看这段关系的流动吧。');

    // 接受牌阵提案 -> 进入洗牌阶段
    act(() => {
      result.current.acceptSpreadProposal(proposalAgent.id);
    });
    expect(result.current.messages[4]).toMatchObject({
      role: 'agent',
      status: 'ritual',
      ritualStage: 'shuffle',
    });

    // 完成抽牌 -> 自动触发流式解牌并透传 consultationContext 与 faceToFace: true
    mockedRerunInterpretation.mockImplementationOnce(async ({ callbacks }) => {
      callbacks.onContent?.('这段关系正处在重新校准的节点上。');
      return {
        interpretation: '这段关系正处在重新校准的节点上。',
        truncated: false,
      };
    });

    const drawnCards = drawCardsForSpread(threeCard);
    act(() => {
      result.current.completeRitualDraw(proposalAgent.id, drawnCards, apiConfig);
    });

    await waitFor(() => {
      expect(result.current.messages[4]).toMatchObject({
        role: 'agent',
        status: 'done',
        content: '这段关系正处在重新校准的节点上。',
      });
    });

    expect(mockedRerunInterpretation).toHaveBeenCalledTimes(1);
    expect(mockedRerunInterpretation.mock.calls[0][0]).toMatchObject({
      spokenSummary: false,
      question: '这段关系过去、现在与未来的走向如何？',
      spread: threeCard,
      drawnCards,
      consultationContext: proposalAgent.consultationContext,
      faceToFace: true,
    });

    // 追问阶段同样透传 consultationContext 与 faceToFace: true
    mockedDecideFollowUp.mockResolvedValueOnce({
      decision: 'direct',
      drawCount: 0,
      reason: '已有牌面已足够回答',
    });
    mockedStreamFollowUp.mockImplementationOnce(async ({ callbacks }) => {
      callbacks.onContent?.('你可以先从一次不带防备的对话开始。');
      return {
        interpretation: '你可以先从一次不带防备的对话开始。',
        truncated: false,
      };
    });

    await act(async () => {
      await result.current.askFollowUp('那我今晚该主动找他聊吗？', apiConfig);
    });

    expect(mockedDecideFollowUp.mock.calls[0][0]).toMatchObject({
      originalQuestion: '这段关系过去、现在与未来的走向如何？',
      consultationContext: proposalAgent.consultationContext,
      faceToFace: true,
    });
    expect(mockedStreamFollowUp.mock.calls[0][0]).toMatchObject({
      spokenSummary: false,
      originalQuestion: '这段关系过去、现在与未来的走向如何？',
      consultationContext: proposalAgent.consultationContext,
      faceToFace: true,
    });

    const afterFollowUp = result.current.messages[4];
    if (afterFollowUp.role !== 'agent') throw new Error('expected agent');
    const followUpId = afterFollowUp.followUps[0].id;

    mockedRerunFollowUp.mockImplementationOnce(async ({ callbacks }) => {
      callbacks.onContent?.('换个说法：先倾听对方的顾虑会更有帮助。');
      return {
        interpretation: '换个说法：先倾听对方的顾虑会更有帮助。',
        truncated: false,
      };
    });

    await act(async () => {
      await result.current.regenerateFollowUp(proposalAgent.id, followUpId, apiConfig);
    });

    expect(mockedRerunFollowUp.mock.calls[0][0]).toMatchObject({
      originalQuestion: '这段关系过去、现在与未来的走向如何？',
      consultationContext: proposalAgent.consultationContext,
      faceToFace: true,
    });
  });

  it('requestSpreadProposal 强制收敛并生成牌阵提案；空上下文时不触发请求', async () => {
    const singleCard = getSpreadById('single')!;
    const { result } = renderHook(() => useAgentChat());

    // 空历史时直接返回
    await act(async () => {
      await result.current.requestSpreadProposal(apiConfig);
    });
    expect(mockedStreamConsultation).not.toHaveBeenCalled();

    // 先做一轮 clarify 对话
    mockedStreamConsultation.mockResolvedValueOnce({
      reply: '先说说你现在最纠结的细节吧。',
      action: 'clarify',
      suggestions: ['想尽快抽牌'],
      spread: null,
      truncated: false,
      usingFallback: false,
    });

    await act(async () => {
      await result.current.sendConsultation('我今天适合开启新计划吗？', apiConfig);
    });

    // 再由用户点击“直接为我选阵抽牌”
    mockedStreamConsultation.mockResolvedValueOnce({
      reply: '好，那我们就抽一张牌看看当下的能量。',
      action: 'propose_spread',
      suggestions: [],
      spreadId: 'single',
      spread: singleCard,
      question: '今天是否适合开启新计划？',
      reason: '单张牌足够看清此刻的行动指引。',
      truncated: false,
      usingFallback: false,
    });

    await act(async () => {
      await result.current.requestSpreadProposal(apiConfig);
    });

    expect(mockedStreamConsultation).toHaveBeenCalledTimes(2);
    expect(mockedStreamConsultation.mock.calls[1][0]).toMatchObject({
      forcePropose: true,
      history: [
        { role: 'user', content: '我今天适合开启新计划吗？' },
        { role: 'reader', content: '先说说你现在最纠结的细节吧。' },
      ],
    });

    expect(result.current.messages).toHaveLength(4);
    expect(result.current.messages[2]).toMatchObject({
      role: 'reader',
      status: 'done',
      content: '好，那我们就抽一张牌看看当下的能量。',
    });
    expect(result.current.messages[3]).toMatchObject({
      role: 'agent',
      mode: 'oracle',
      status: 'ritual',
      ritualStage: 'proposal',
      spread: singleCard,
      resolvedQuestion: '今天是否适合开启新计划？',
    });
  });

  it('在牌阵提案阶段继续输入消息会移除未抽牌的提案并延续对谈', async () => {
    const threeCard = getSpreadById('three-card')!;
    const twoOptions = getSpreadById('two-options')!;

    mockedStreamConsultation.mockResolvedValueOnce({
      reply: '我为你推荐三张牌阵。',
      action: 'propose_spread',
      suggestions: [],
      spreadId: 'three-card',
      spread: threeCard,
      question: '接下来三个月我的状态如何？',
      reason: '看看过去现在与未来。',
      truncated: false,
      usingFallback: false,
    });

    const { result } = renderHook(() => useAgentChat());

    await act(async () => {
      await result.current.sendConsultation('我想看看近况', apiConfig);
    });

    expect(result.current.messages).toHaveLength(3);
    expect(result.current.messages[2]).toMatchObject({
      role: 'agent',
      ritualStage: 'proposal',
    });

    // 用户没有点开始抽牌，而是继续补充“其实我是在两个offer之间犹豫”
    mockedStreamConsultation.mockImplementationOnce(async ({ history }) => {
      expect(history).toEqual([
        { role: 'user', content: '我想看看近况' },
        { role: 'reader', content: '我为你推荐三张牌阵。' },
        { role: 'user', content: '其实我是在两个offer之间犹豫' },
      ]);
      return {
        reply: '明白，那我们换二择一牌阵来对比两条路。',
        action: 'propose_spread',
        suggestions: [],
        spreadId: 'two-options',
        spread: twoOptions,
        question: '面对这两个工作 offer 我该如何抉择？',
        reason: '专门对比两个选择的发展与结果。',
        truncated: false,
        usingFallback: false,
      };
    });

    await act(async () => {
      await result.current.sendConsultation('其实我是在两个offer之间犹豫', apiConfig);
    });

    // 旧的 proposal 已被移除，只剩新的完整对谈和新的 proposal
    expect(result.current.messages).toHaveLength(5);
    expect(result.current.messages.map((m) => m.role)).toEqual([
      'user',
      'reader',
      'user',
      'reader',
      'agent',
    ]);
    expect(result.current.messages[4]).toMatchObject({
      role: 'agent',
      ritualStage: 'proposal',
      spread: twoOptions,
      resolvedQuestion: '面对这两个工作 offer 我该如何抉择？',
    });
  });

  it('changeProposedSpread / chooseRitualSpread / discardRitual / retryReaderMessage 状态流转正确', async () => {
    const threeCard = getSpreadById('three-card')!;
    const celticCross = getSpreadById('celtic-cross')!;

    // 第一次司牌者回复失败
    mockedStreamConsultation.mockRejectedValueOnce(
      new LLMError({ code: 'NETWORK_ERROR', message: '网络暂时不通', retryable: true }),
    );

    const { result } = renderHook(() => useAgentChat());

    await act(async () => {
      await result.current.sendConsultation('帮我看看今年事业', apiConfig);
    });

    expect(result.current.messages[1]).toMatchObject({
      role: 'reader',
      status: 'error',
      error: '网络暂时不通',
    });

    const failedReaderId = result.current.messages[1].id;

    // 重试司牌者消息 -> 返回提案
    mockedStreamConsultation.mockResolvedValueOnce({
      reply: '今年事业很适合用三张牌理一下脉络。',
      action: 'propose_spread',
      suggestions: [],
      spreadId: 'three-card',
      spread: threeCard,
      question: '今年我的事业发展走向如何？',
      reason: '从过去积累看到未来突破。',
      truncated: false,
      usingFallback: false,
    });

    await act(async () => {
      await result.current.retryReaderMessage(failedReaderId, apiConfig);
    });

    expect(result.current.messages).toHaveLength(3);
    const agentId = result.current.messages[2].id;
    expect(result.current.messages[2]).toMatchObject({
      role: 'agent',
      mode: 'oracle',
      status: 'ritual',
      ritualStage: 'proposal',
      spread: threeCard,
    });

    // 更换牌阵 -> spread 阶段，保留 mode: 'oracle'
    act(() => {
      result.current.changeProposedSpread(agentId);
    });
    expect(result.current.messages[2]).toMatchObject({
      role: 'agent',
      mode: 'oracle',
      ritualStage: 'spread',
    });

    // 选定新牌阵 -> shuffle 阶段
    act(() => {
      result.current.chooseRitualSpread(agentId, celticCross);
    });
    expect(result.current.messages[2]).toMatchObject({
      role: 'agent',
      mode: 'oracle',
      ritualStage: 'shuffle',
      spread: celticCross,
    });

    // 对谈模式下放弃抽牌仅移除 AgentMessage，保留用户与司牌者的对话
    act(() => {
      result.current.discardRitual(agentId);
    });
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages.map((m) => m.role)).toEqual(['user', 'reader']);
  });
});
