'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';

import { useSettingsDialog } from '@/components/AppShell';
import { Composer, type ComposerIntent } from '@/components/Composer';
import { OracleLetter, type OracleLetterActions } from '@/components/OracleLetter';
import { ReaderDialogue } from '@/components/ReaderDialogue';
import type { ReaderMood } from '@/components/ReaderPresence';
import { SanctuaryStage } from '@/components/sanctuary/SanctuaryStage';
import { SanctuaryTopBar } from '@/components/sanctuary/SanctuaryTopBar';
import {
  useAgentChat,
  type AgentMessage,
  type DrawMode,
  type ReaderMessage,
} from '@/hooks/useAgentChat';
import { useApiConfig } from '@/hooks/useApiConfig';
import { getReaderOpening } from '@/lib/agent/oracleDialogue';
import { formatMonthDay, weekdayName } from '@/lib/dates';
import { formatLunarDate } from '@/lib/lunar';

/** 开场时桌面上的四句轻声话题 */
const WHISPER_TOPICS = [
  { label: '工作', question: '最近的工作状态，我该怎么调整？' },
  { label: '关系', question: '我和 Ta 的关系接下来会怎样发展？' },
  { label: '抉择', question: '眼前有两个选择，我该怎么决定？' },
  { label: '今日', question: '今天有什么需要特别留意的？' },
];

function dateLine(date: Date): string {
  const lunar = formatLunarDate(date);
  return `${formatMonthDay(date)} · ${weekdayName(date)}${lunar ? ` · ${lunar}` : ''}`;
}

/** 圣所 · 沉浸式当面占卜。复用首页同一套对话状态机与本地会话。 */
export default function SanctuaryPage(): ReactElement {
  const chat = useAgentChat();
  const { messages, isHydrated, isRunning } = chat;
  const { config, isLoaded, canUseApi } = useApiConfig();
  const { openSettings } = useSettingsDialog();

  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<DrawMode>('oracle');
  const [focusSignal, setFocusSignal] = useState(0);
  const [today, setToday] = useState<Date | null>(null);
  const [autoShuffleId, setAutoShuffleId] = useState<string | null>(null);
  const [forceNewTopic, setForceNewTopic] = useState(false);

  useEffect(() => {
    // 日期只在客户端取，避免服务端与浏览器跨零点时渲染不一致
    queueMicrotask(() => setToday(new Date()));
  }, []);

  const lastMsg = messages.at(-1);
  const lastAgent = useMemo(
    () => messages.findLast((m): m is AgentMessage => m.role === 'agent'),
    [messages],
  );
  const lastReader = useMemo(
    () => messages.findLast((m): m is ReaderMessage => m.role === 'reader'),
    [messages],
  );

  const isBusy =
    isRunning ||
    lastReader?.status === 'running' ||
    lastAgent?.status === 'running' ||
    Boolean(lastAgent?.followUps.some((fu) => fu.status === 'running'));

  const hasActiveDrawRitual =
    (lastAgent?.status === 'ritual' && lastAgent.ritualStage !== 'proposal') ||
    Boolean(lastAgent?.followUps.some((fu) => fu.status === 'ritual'));

  const isProposalPending =
    lastMsg?.role === 'agent' &&
    lastMsg.status === 'ritual' &&
    lastMsg.ritualStage === 'proposal';

  const canFollowUp =
    !hasActiveDrawRitual &&
    !isProposalPending &&
    lastMsg?.role !== 'reader' &&
    Boolean(lastAgent?.status === 'done' && lastAgent.spread && lastAgent.content);

  const intent: ComposerIntent = hasActiveDrawRitual
    ? 'blocked'
    : isProposalPending
      ? 'proposal'
      : lastMsg?.role === 'reader'
        ? 'consult'
        : canFollowUp && !forceNewTopic
          ? 'follow-up'
          : 'new';

  const needsApi =
    intent === 'follow-up' ||
    intent === 'consult' ||
    intent === 'proposal' ||
    mode === 'oracle';
  const canSubmit =
    draft.trim().length > 0 && !isBusy && intent !== 'blocked' && (!needsApi || canUseApi);

  const resetSession = (): void => {
    setForceNewTopic(false);
    setAutoShuffleId(null);
    setMode('oracle');
    chat.reset();
  };

  const scrollBox = useRef<HTMLDivElement>(null);
  const scrollToActiveRitual = (): void => {
    const activeFu = lastAgent?.followUps.find((fu) => fu.status === 'ritual');
    const targetId = activeFu ? `fu-${activeFu.id}` : lastAgent ? `a-${lastAgent.id}` : null;
    if (targetId) {
      document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSubmit = (): void => {
    const text = draft.trim();
    if (!canSubmit) return;
    setForceNewTopic(false);
    setAutoShuffleId(null);
    if (intent === 'follow-up') void chat.askFollowUp(text, config);
    else if (intent === 'consult' || intent === 'proposal') void chat.sendConsultation(text, config);
    else if (mode === 'self') chat.startRitual(text);
    else void chat.sendConsultation(text, config);
    setDraft('');
  };

  const startTopic = (question: string): void => {
    if (isBusy) return;
    if (canUseApi && mode === 'oracle') {
      setForceNewTopic(false);
      setAutoShuffleId(null);
      void chat.sendConsultation(question, config);
    } else {
      setDraft(question);
      setFocusSignal((n) => n + 1);
    }
  };

  const actions: OracleLetterActions = {
    regenerate: (agentId) => chat.regenerateAgentMessage(agentId, config),
    regenerateFollowUp: (agentId, followUpId) => chat.regenerateFollowUp(agentId, followUpId, config),
    acceptProposal: (agentId) => {
      setAutoShuffleId(agentId);
      chat.acceptSpreadProposal(agentId);
    },
    changeSpread: (agentId) => {
      setAutoShuffleId((prev) => (prev === agentId ? null : prev));
      chat.changeProposedSpread(agentId);
    },
    chooseSpread: chat.chooseRitualSpread,
    backToSpreadChoice: chat.backToSpreadChoice,
    completeDraw: (agentId, cards) =>
      chat.completeRitualDraw(agentId, cards, canUseApi ? config : undefined),
    quickDraw: (agentId) => chat.quickDrawOracle(agentId, config),
    reveal: (agentId, all) => chat.revealCards(agentId, all, canUseApi ? config : undefined),
    interpret: (agentId) => chat.interpretRitual(agentId, config),
    handOver: (agentId) => chat.handOverToOracle(agentId, config),
    discard: chat.discardRitual,
    completeFollowUpDraw: (agentId, followUpId, cards) =>
      chat.completeFollowUpDraw(agentId, followUpId, cards, canUseApi ? config : undefined),
    quickDrawFollowUp: (agentId, followUpId) => chat.quickDrawFollowUp(agentId, followUpId, config),
    revealFollowUp: (agentId, followUpId, all) =>
      chat.revealFollowUpCards(agentId, followUpId, all, canUseApi ? config : undefined),
    interpretFollowUp: (agentId, followUpId) => chat.interpretFollowUp(agentId, followUpId, config),
    discardFollowUp: chat.discardFollowUp,
    openSettings,
  };

  const lastUserId = messages.findLast((m) => m.role === 'user')?.id;
  const scrollTarget = useMemo(() => {
    if (!lastMsg) return undefined;
    if (lastMsg.role === 'user') return `q-${lastMsg.id}`;
    if (lastMsg.role === 'reader') return `r-${lastMsg.id}`;
    const latestFollowUp = lastMsg.followUps.at(-1);
    if (latestFollowUp) return `fu-${latestFollowUp.id}`;
    if (
      (lastMsg.status === 'ritual' && lastMsg.ritualStage === 'proposal') ||
      Boolean(lastMsg.consultationContext)
    ) {
      return `a-${lastMsg.id}`;
    }
    return lastUserId ? `q-${lastUserId}` : `a-${lastMsg.id}`;
  }, [lastMsg, lastUserId]);

  const scrolledTo = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!scrollTarget) return;
    if (scrolledTo.current === scrollTarget) return;
    const first = scrolledTo.current === undefined;
    scrolledTo.current = scrollTarget;
    const el = document.getElementById(scrollTarget);
    if (!el) return;
    // 首次载入历史对话时直接定位，之后平滑滚动
    el.scrollIntoView({ behavior: first ? 'auto' : 'smooth', block: 'start' });
  }, [scrollTarget, isHydrated]);

  const { mood: readerMood, statusText: readerStatusText } = useMemo((): {
    mood: ReaderMood;
    statusText: string;
  } => {
    if (
      lastReader?.status === 'running' ||
      (lastAgent?.status === 'running' && !lastAgent.spread)
    ) {
      return {
        mood: 'listening',
        statusText: lastAgent?.status === 'running' && !lastAgent.spread ? '在帮你挑牌阵' : '认真听你说',
      };
    }
    if (lastAgent?.status === 'ritual' && lastAgent.ritualStage === 'proposal') {
      return {
        mood: 'proposing',
        statusText: lastAgent.spread ? `帮你挑好了「${lastAgent.spread.nameCn}」` : '挑一副合适的牌阵',
      };
    }
    if (hasActiveDrawRitual) {
      const stage = lastAgent?.status === 'ritual' ? lastAgent.ritualStage : null;
      const statusText =
        stage === 'spread'
          ? '等你挑牌阵'
          : stage === 'shuffle'
            ? '等你来抽牌'
            : stage === 'reveal'
              ? '等你来翻牌'
              : '等你抽补充牌';
      return { mood: 'ritual', statusText };
    }
    if (
      lastAgent?.status === 'running' ||
      Boolean(lastAgent?.followUps.some((fu) => fu.status === 'running'))
    ) {
      return { mood: 'reading', statusText: '正在为你看牌' };
    }
    return {
      mood: 'idle',
      statusText: lastMsg?.role === 'reader' ? '等你慢慢说' : '星灯点亮中',
    };
  }, [lastReader, lastAgent, hasActiveDrawRitual, lastMsg]);

  const hasReaderSession = useMemo(
    () =>
      mode === 'oracle' ||
      messages.some((m) => m.role === 'reader' || (m.role === 'agent' && m.mode === 'oracle')),
    [mode, messages],
  );

  const needsSetup = isLoaded && !canUseApi;
  const opening = getReaderOpening(today ?? undefined);
  const isEmpty = messages.length === 0;

  const composerProps = {
    value: draft,
    onChange: setDraft,
    onSubmit: handleSubmit,
    onStop: chat.cancel,
    intent,
    mode,
    onModeChange: setMode,
    canSubmit,
    isRunning,
    isBusy,
    focusSignal,
  };

  return (
    <div className="sanctuary-scope relative isolate flex h-[100dvh] flex-col overflow-hidden">
      <SanctuaryStage mood={isEmpty ? 'idle' : readerMood} />

      <SanctuaryTopBar
        statusText={isEmpty ? '星灯点亮中' : readerStatusText}
        showNewSession={!isEmpty && isHydrated}
        newSessionDisabled={isBusy}
        needsSetup={needsSetup}
        onNewSession={resetSession}
        onOpenSettings={openSettings}
      />

      <main id="main-content" className="relative z-10 flex min-h-0 flex-1 flex-col">
        {!isHydrated ? (
          <div className="flex flex-1 items-end justify-center px-4 pb-10" aria-busy>
            <div className="sanctuary-glass w-full max-w-2xl space-y-3 p-6">
              <div className="skeleton h-4 w-40" />
              <div className="skeleton h-8 w-72 max-w-full" />
            </div>
          </div>
        ) : isEmpty ? (
          /* ─── 开场：占卜师坐在对面，等你开口 ─── */
          <div className="flex min-h-0 flex-1 flex-col justify-end overflow-y-auto px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-20">
            <section className="anim-rise mx-auto flex w-full max-w-2xl flex-col items-center text-center">
              <p className="text-xs tracking-[0.28em] text-accent/90">
                {today ? dateLine(today) : opening.timeLabel}
              </p>
              <h1 className="sanctuary-greeting mt-3">欢迎光临呀，坐下来聊聊吧～今晚想聊点什么？</h1>
              <p className="mt-3 max-w-lg font-hand text-[16px] leading-relaxed text-ink-soft md:text-[17px]">
                {mode === 'oracle'
                  ? opening.subtext
                  : '你来挑牌阵、亲手洗牌抽牌，抽完后我再慢慢帮你看牌呀。'}
              </p>

              <div className="mt-5 flex flex-wrap justify-center gap-2" role="group" aria-label="可以从这些话题开始">
                {WHISPER_TOPICS.map((topic) => (
                  <button
                    key={topic.label}
                    type="button"
                    disabled={isBusy}
                    className="sanctuary-chip"
                    onClick={() => startTopic(topic.question)}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>

              <div className="mt-5 w-full text-left">
                <Composer variant="dock" {...composerProps} />
                <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-ink-muted">
                  <span>{mode === 'oracle' ? '先和占卜师面对面聊聊' : '由你亲手抽牌'}</span>
                  <span className="text-line-strong" aria-hidden>·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode((prev) => (prev === 'oracle' ? 'self' : 'oracle'));
                      setFocusSignal((n) => n + 1);
                    }}
                    className="link-quiet"
                  >
                    {mode === 'oracle' ? '改由我自己抽' : '改和占卜师对坐'}
                  </button>
                </div>
              </div>

              {needsSetup && (
                <div className="sanctuary-glass mt-4 flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-2 px-4 py-3 text-sm text-ink-soft">
                  <span>
                    还没有配置模型 API。
                    {mode === 'self' ? '可以先亲手抽牌，解读前再配置。' : '占卜师需要它才能与你对话。'}
                  </span>
                  <button type="button" onClick={openSettings} className="link">
                    去配置
                  </button>
                  {mode === 'oracle' && (
                    <button type="button" onClick={() => setMode('self')} className="link-quiet">
                      先自己抽牌
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* ─── 对话中：上方留出占卜师，下方桌面上展开对话与牌阵 ─── */
          <>
            <div
              ref={scrollBox}
              className="sanctuary-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-[34dvh] sm:px-5 md:pt-[40dvh]"
            >
              <div className="mx-auto flex max-w-3xl flex-col gap-4 pb-4 pt-4">
                {messages.map((msg, index) => {
                  if (msg.role === 'user') {
                    const startsNewRound = index > 0 && messages[index - 1]?.role === 'agent';
                    return (
                      <div key={msg.id} className={index > 0 ? 'mt-4' : undefined}>
                        {startsNewRound && (
                          <div className="mb-5 flex items-center gap-3 text-xs tracking-[0.14em] text-ink-muted" aria-hidden>
                            <span className="h-px flex-1 bg-line" />
                            <span>新一轮</span>
                            <span className="h-px flex-1 bg-line" />
                          </div>
                        )}
                        <div
                          id={`q-${msg.id}`}
                          className="anim-rise flex scroll-mt-6 items-start justify-end gap-3"
                        >
                          <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm border border-voice/25 bg-voice-soft/60 px-4 py-2.5 text-right font-hand text-[18px] leading-relaxed text-voice backdrop-blur-md md:text-[19px]">
                            {msg.content}
                          </p>
                          <span className="voice-label mt-1.5">{hasReaderSession ? '你' : '问'}</span>
                        </div>
                      </div>
                    );
                  }

                  if (msg.role === 'reader') {
                    return (
                      <div key={msg.id} className="scroll-mt-6 [&>article]:scroll-mt-6">
                        <ReaderDialogue
                          id={msg.id}
                          content={msg.content}
                          status={msg.status}
                          suggestions={msg.suggestions}
                          error={msg.error}
                          notice={msg.notice}
                          retry={msg.retry}
                          isLatest={index === messages.length - 1}
                          isBusy={isBusy}
                          canUseApi={canUseApi}
                          showProposeShortcut={index === messages.length - 1 && !isBusy && canUseApi}
                          onSelectSuggestion={(text) => {
                            if (canUseApi && !isBusy) {
                              setForceNewTopic(false);
                              setAutoShuffleId(null);
                              void chat.sendConsultation(text, config);
                            }
                          }}
                          onRequestSpread={() => {
                            if (canUseApi && !isBusy) {
                              setForceNewTopic(false);
                              setAutoShuffleId(null);
                              void chat.requestSpreadProposal(config);
                            }
                          }}
                          onRetry={() => {
                            if (canUseApi && !isBusy) {
                              void chat.retryReaderMessage(msg.id, config);
                            }
                          }}
                          onOpenSettings={openSettings}
                        />
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="[&>article]:scroll-mt-6">
                      <OracleLetter
                        message={msg}
                        isBusy={isBusy}
                        canUseApi={canUseApi}
                        autoShuffle={autoShuffleId === msg.id}
                        actions={actions}
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="relative z-20 shrink-0 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 sm:px-5">
              <div className="mx-auto max-w-3xl">
                <Composer variant="dock" {...composerProps} />
                <div className="mt-1.5 flex min-h-5 flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-xs leading-relaxed text-ink-muted">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    {intent === 'follow-up' && (
                      <>
                        <span>追问会接着这次的牌回答；想问别的事，可</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setForceNewTopic(true);
                            setFocusSignal((n) => n + 1);
                          }}
                          className="link shrink-0"
                        >
                          开启新一轮
                        </button>
                        <span>。</span>
                      </>
                    )}

                    {intent === 'new' && (
                      <>
                        <span>
                          {canFollowUp ? '正在开启新一轮' : '准备开始'} · {mode === 'oracle' ? '占卜师对坐' : '我自己抽'}
                        </span>
                        <span className="text-line-strong" aria-hidden>·</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setMode((prev) => (prev === 'oracle' ? 'self' : 'oracle'));
                            setFocusSignal((n) => n + 1);
                          }}
                          className="link-quiet shrink-0"
                        >
                          {mode === 'oracle' ? '改由我自己抽' : '改和占卜师对坐'}
                        </button>
                        {canFollowUp && (
                          <>
                            <span className="text-line-strong" aria-hidden>·</span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setForceNewTopic(false);
                                setFocusSignal((n) => n + 1);
                              }}
                              className="link shrink-0"
                            >
                              回到追问
                            </button>
                          </>
                        )}
                      </>
                    )}

                    {intent === 'consult' && (
                      <>
                        <span>继续说说你的想法，或</span>
                        <button
                          type="button"
                          disabled={isBusy || !canUseApi}
                          onClick={() => {
                            if (canUseApi && !isBusy) {
                              setForceNewTopic(false);
                              setAutoShuffleId(null);
                              void chat.requestSpreadProposal(config);
                            }
                          }}
                          className="link shrink-0"
                        >
                          直接请占卜师定牌阵
                        </button>
                        <span>。</span>
                      </>
                    )}

                    {intent === 'proposal' && lastMsg?.role === 'agent' && (
                      <>
                        <span>可直接</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => actions.acceptProposal(lastMsg.id)}
                          className="link shrink-0"
                        >
                          开始洗牌抽牌
                        </button>
                        <span>、</span>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => actions.changeSpread(lastMsg.id)}
                          className="link-quiet shrink-0"
                        >
                          换个牌阵
                        </button>
                        <span>，或继续补充细节。</span>
                      </>
                    )}

                    {intent === 'blocked' && (
                      <>
                        <span>这次的牌还没抽完，先完成牌桌上的步骤。</span>
                        <button type="button" onClick={scrollToActiveRitual} className="link shrink-0">
                          回到牌桌
                        </button>
                      </>
                    )}
                  </div>

                  {needsSetup && (
                    <button type="button" onClick={openSettings} className="link shrink-0">
                      去配置 API
                    </button>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
