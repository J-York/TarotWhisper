'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import Link from 'next/link';

import { CardPlate } from '@/components/CardPlate';
import { Composer, type ComposerIntent } from '@/components/Composer';
import { OracleLetter, type OracleLetterActions } from '@/components/OracleLetter';
import { ReaderDialogue } from '@/components/ReaderDialogue';
import { ReaderPresence, type ReaderMood } from '@/components/ReaderPresence';
import { useSettingsDialog } from '@/components/AppShell';
import {
  useAgentChat,
  type AgentMessage,
  type DrawMode,
  type ReaderMessage,
} from '@/hooks/useAgentChat';
import { useApiConfig } from '@/hooks/useApiConfig';
import { getReaderOpening, ORACLE_STARTERS } from '@/lib/agent/oracleDialogue';
import { formatMonthDay, weekdayName } from '@/lib/dates';
import { formatLunarDate } from '@/lib/lunar';
import { getReadings } from '@/lib/readingStorage';
import { getDailyDraw } from '@/lib/tarot/daily';
import type { Reading } from '@/lib/tarot/types';

const SUGGESTIONS = [
  { label: '工作', question: '最近的工作状态，我该怎么调整？' },
  { label: '关系', question: '我和 Ta 的关系接下来会怎样发展？' },
  { label: '抉择', question: '眼前有两个选择，我该怎么决定？' },
  { label: '今天', question: '今天有什么需要特别留意的？' },
];

export default function OraclePage(): ReactElement {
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
    const params = new URLSearchParams(window.location.search);
    const nextMode = params.get('mode');
    const prefill = params.get('q')?.trim();
    if (nextMode === 'self' || prefill) {
      queueMicrotask(() => {
        if (nextMode === 'self') setMode('self');
        if (prefill) {
          setDraft(prefill);
          setForceNewTopic(true);
          setFocusSignal((n) => n + 1);
        }
      });
      window.history.replaceState(null, '', '/');
    }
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

  // 离开页面再回来时，上一个实例发起的流仍在后台写入；此时不能再发起新的回合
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

  // 亲手抽牌前几步不需要 API，解读时再提示配置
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
    chat.reset();
  };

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
    // 首次载入历史对话时不滚动，只记下位置
    if (scrolledTo.current === undefined) {
      scrolledTo.current = scrollTarget;
      return;
    }
    if (scrolledTo.current === scrollTarget) return;
    scrolledTo.current = scrollTarget;
    document.getElementById(scrollTarget)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [scrollTarget]);

  const { mood: readerMood, statusText: readerStatusText } = useMemo((): {
    mood: ReaderMood;
    statusText?: string;
  } => {
    if (
      lastReader?.status === 'running' ||
      (lastAgent?.status === 'running' && !lastAgent.spread)
    ) {
      return {
        mood: 'listening',
        statusText: lastAgent?.status === 'running' && !lastAgent.spread ? '正在择定牌阵' : '正在倾听',
      };
    }
    if (lastAgent?.status === 'ritual' && lastAgent.ritualStage === 'proposal') {
      return {
        mood: 'proposing',
        statusText: lastAgent.spread
          ? `已为你备好「${lastAgent.spread.nameCn}」`
          : '为你择定牌阵',
      };
    }
    if (hasActiveDrawRitual) {
      const stage = lastAgent?.status === 'ritual' ? lastAgent.ritualStage : null;
      const statusText =
        stage === 'spread'
          ? '静候你选牌阵'
          : stage === 'shuffle'
            ? '静候你洗牌抽牌'
            : stage === 'reveal'
              ? '静候你翻牌'
              : '静候你抽补充牌';
      return { mood: 'ritual', statusText };
    }
    if (
      lastAgent?.status === 'running' ||
      Boolean(lastAgent?.followUps.some((fu) => fu.status === 'running'))
    ) {
      return { mood: 'reading', statusText: '正在细读牌面' };
    }
    return {
      mood: 'idle',
      statusText: lastMsg?.role === 'reader' ? '静候你的回应' : '烛火正明',
    };
  }, [lastReader, lastAgent, hasActiveDrawRitual, lastMsg]);

  const hasReaderSession = useMemo(
    () =>
      mode === 'oracle' ||
      messages.some((m) => m.role === 'reader' || (m.role === 'agent' && m.mode === 'oracle')),
    [mode, messages],
  );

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

  const needsSetup = isLoaded && !canUseApi;
  const opening = getReaderOpening(today ?? undefined);

  if (!isHydrated) {
    return (
      <main id="main-content" className="page-container page-main" aria-busy>
        <div className="max-w-2xl space-y-4">
          <div className="skeleton h-4 w-48" />
          <div className="skeleton h-10 w-80 max-w-full" />
          <div className="skeleton mt-8 h-44 w-full" />
        </div>
      </main>
    );
  }

  if (messages.length === 0) {
    return (
      <main id="main-content" className="page-container page-main">
        <div className="grid gap-14 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-16">
          <section className="anim-rise max-w-2xl">
            {mode === 'oracle' ? (
              <>
                <ReaderPresence mood="idle" statusText={opening.timeLabel} />
                <h1 className="page-title mt-5">{opening.greeting}</h1>
                <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-soft">
                  {opening.subtext}
                </p>
              </>
            ) : (
              <>
                <p className="kicker min-h-5">{today ? dateLine(today) : ''}</p>
                <h1 className="page-title mt-4">此刻，你想问什么？</h1>
                <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-soft">
                  把问题写下来，抽一副牌，收一封回信。每次解读都会自动存进手札。
                </p>
              </>
            )}

            <div className="mt-8">
              <Composer variant="hero" {...composerProps} />
            </div>

            {needsSetup && (
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-line border-l-[3px] border-l-accent bg-surface px-4 py-3 text-sm text-ink-soft">
                <span>
                  还没有配置模型 API。{mode === 'self' ? '可以先亲手抽牌，解读前再配置。' : '占卜师需要它才能与你对话。'}
                </span>
                <button type="button" onClick={openSettings} className="link">
                  去配置
                </button>
              </div>
            )}

            {mode === 'oracle' ? (
              <div className="mt-8">
                <p className="text-[13px] text-ink-muted">不知道怎么开头？可以先这样说：</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {ORACLE_STARTERS.map((starter) => (
                    <button
                      key={starter.label}
                      type="button"
                      disabled={isBusy}
                      className="whisper-chip"
                      onClick={() => {
                        if (canUseApi) {
                          setForceNewTopic(false);
                          setAutoShuffleId(null);
                          void chat.sendConsultation(starter.prompt, config);
                        } else {
                          setDraft(starter.prompt);
                          setFocusSignal((n) => n + 1);
                        }
                      }}
                    >
                      <span className="text-accent">{starter.label}</span>
                      <span>{starter.prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-8">
                <p className="text-[13px] text-ink-muted">不知道怎么问？从这里开个头：</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className="chip"
                      onClick={() => {
                        setDraft(s.question);
                        setFocusSignal((n) => n + 1);
                      }}
                    >
                      <span className="text-accent">{s.label}</span>
                      {s.question}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          <aside className="anim-rise space-y-10 [animation-delay:120ms] lg:pt-2">
            <TodayCard today={today} />
            <RecentEntries />
          </aside>
        </div>
      </main>
    );
  }

  return (
    <main id="main-content" className="page-container page-main pb-56 md:pb-48">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <p className="kicker">{today ? dateLine(today) : '神谕'}</p>
            <ReaderPresence compact mood={readerMood} statusText={readerStatusText} />
          </div>
          <button
            type="button"
            onClick={resetSession}
            disabled={isBusy}
            className="link-quiet shrink-0 text-[13px]"
          >
            新的一页
          </button>
        </div>

        <div className="mt-8 flex flex-col gap-5">
          {messages.map((msg, index) => {
            if (msg.role === 'user') {
              const startsNewRound = index > 0 && messages[index - 1]?.role === 'agent';
              return (
                <div key={msg.id} className={index > 0 ? 'mt-8' : undefined}>
                  {startsNewRound && (
                    <div className="mb-8 flex items-center gap-3 text-xs tracking-[0.14em] text-ink-muted" aria-hidden>
                      <span className="h-px flex-1 bg-line" />
                      <span>新一轮</span>
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <div
                    id={`q-${msg.id}`}
                    className="anim-rise flex scroll-mt-28 items-start gap-3"
                  >
                    <span className="voice-label mt-1">{hasReaderSession ? '你' : '问'}</span>
                    <p className="whitespace-pre-wrap font-hand text-[19px] leading-relaxed text-voice md:text-xl">
                      {msg.content}
                    </p>
                  </div>
                </div>
              );
            }

            if (msg.role === 'reader') {
              return (
                <ReaderDialogue
                  key={msg.id}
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
              );
            }

            return (
              <OracleLetter
                key={msg.id}
                message={msg}
                isBusy={isBusy}
                canUseApi={canUseApi}
                autoShuffle={autoShuffleId === msg.id}
                actions={actions}
              />
            );
          })}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-canvas/95 backdrop-blur-md md:bottom-0">
        <div className="page-container py-3 md:pb-4">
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
                    <span>或</span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={resetSession}
                      className="link-quiet shrink-0"
                    >
                      翻开新的一页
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
                    <span className="text-line-strong" aria-hidden>·</span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={resetSession}
                      className="link-quiet shrink-0"
                    >
                      翻开新的一页
                    </button>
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
                    <span>，或在这里继续补充细节。</span>
                  </>
                )}

                {intent === 'blocked' && (
                  <>
                    <span>这次的牌还没抽完，先完成牌桌上的步骤。</span>
                    <button
                      type="button"
                      onClick={scrollToActiveRitual}
                      className="link shrink-0"
                    >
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
      </div>
    </main>
  );
}

function dateLine(date: Date): string {
  const lunar = formatLunarDate(date);
  return `${formatMonthDay(date)} · ${weekdayName(date)}${lunar ? ` · ${lunar}` : ''}`;
}

/* ─── 侧栏 ─── */

function TodayCard({ today }: { today: Date | null }): ReactElement {
  const draw = useMemo(() => (today ? getDailyDraw(today) : null), [today]);

  return (
    <section aria-labelledby="today-card-title">
      <div className="flex items-baseline justify-between">
        <h2 id="today-card-title" className="kicker">
          今日一牌
        </h2>
        <Link href="/daily" className="link-quiet text-[13px]">
          月历与解读
        </Link>
      </div>
      {draw ? (
        <Link href="/daily" className="group mt-4 flex gap-4">
          <CardPlate
            card={draw.card}
            isReversed={draw.isReversed}
            sizes="80px"
            decorative
            className="w-20 shrink-0 transition-transform duration-300 group-hover:-translate-y-0.5"
          />
          <span className="min-w-0 pt-1">
            <span className="block text-lg font-semibold text-ink group-hover:text-accent">
              {draw.card.nameCn}
            </span>
            <span className="font-latin text-sm italic text-ink-muted">{draw.card.name}</span>
            <span className={`mt-1 block text-[13px] ${draw.isReversed ? 'text-accent' : 'text-ink-muted'}`}>
              {draw.isReversed ? '逆位' : '正位'}
            </span>
            <span className="mt-2 line-clamp-2 break-keep text-[13px] leading-relaxed text-ink-soft">
              {(draw.isReversed ? draw.card.keywords.reversed : draw.card.keywords.upright).join(' · ')}
            </span>
          </span>
        </Link>
      ) : (
        <div className="mt-4 flex gap-4" aria-hidden>
          <div className="skeleton aspect-[3/5] w-20" />
          <div className="flex-1 space-y-2 pt-1">
            <div className="skeleton h-5 w-20" />
            <div className="skeleton h-4 w-24" />
          </div>
        </div>
      )}
    </section>
  );
}

function RecentEntries(): ReactElement {
  const [readings, setReadings] = useState<Reading[] | null>(null);

  useEffect(() => {
    queueMicrotask(() => setReadings(getReadings().slice(0, 3)));
  }, []);

  return (
    <section aria-labelledby="recent-title">
      <div className="flex items-baseline justify-between">
        <h2 id="recent-title" className="kicker">
          最近的手札
        </h2>
        {readings && readings.length > 0 && (
          <Link href="/history" className="link-quiet text-[13px]">
            全部
          </Link>
        )}
      </div>
      {readings === null ? null : readings.length === 0 ? (
        <p className="mt-4 text-[13px] leading-relaxed text-ink-muted">
          还没有记录。每次解读完成后会自动存进来。
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {readings.map((r) => (
            <li key={r.id}>
              <Link href={`/history/${r.id}`} className="group block py-3">
                <span className="text-xs text-ink-muted">
                  {formatMonthDay(r.createdAt)} · {r.spread.nameCn}
                </span>
                <span className="mt-0.5 line-clamp-2 font-hand text-base leading-snug text-voice group-hover:text-accent">
                  {r.question}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
