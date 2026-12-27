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
import type { ChatMessage } from '@/hooks/useAgentChat';

/** 开场时桌面上的四句轻声话题 */
const WHISPER_TOPICS = [
  { label: '工作', question: '最近的工作状态，我该怎么调整？' },
  { label: '关系', question: '我和 Ta 的关系接下来会怎样发展？' },
  { label: '抉择', question: '眼前有两个选择，我该怎么决定？' },
  { label: '今日', question: '今天有什么需要特别留意的？' },
];

function plainLine(text: string): string {
  return text
    .replace(/<(think|thinking)>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(think|thinking)>[\s\S]*$/gi, '')
    .replace(/<\/(think|thinking)>/gi, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_>`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 底部对白卡只取此刻这一句，完整往来留在手札里 */
function currentUtterance(messages: ChatMessage[]): { question: string; spoken: string } {
  const lastUser = messages.findLast((m) => m.role === 'user');
  const question = lastUser && lastUser.role === 'user' ? lastUser.content : '';
  const last = messages.at(-1);
  if (!last) return { question: '', spoken: '' };
  if (last.role === 'user') {
    return { question: last.content, spoken: '我在听，你慢慢说。' };
  }
  if (last.role === 'reader') {
    const spoken = plainLine(last.content) || (last.status === 'running' ? '让我想一想……' : last.error || '我在听。');
    return { question, spoken };
  }
  const followUp = last.followUps.at(-1);
  if (followUp) {
    const spoken =
      plainLine(followUp.interpretation) ||
      (followUp.status === 'running'
        ? '正在接着这次的牌往下看……'
        : followUp.status === 'ritual'
          ? '补充的牌还在桌上，打开手札就能继续。'
          : followUp.error || '这一问我记下了。');
    return { question: followUp.question || question, spoken };
  }
  if (last.status === 'ritual' && last.ritualStage === 'proposal') {
    const spread = last.spread ? `「${last.spread.nameCn}」` : '一副牌阵';
    const reason = plainLine(last.spreadReason);
    return { question, spoken: reason || `我帮你挑了${spread}。要不要就用它？` };
  }
  if (last.status === 'ritual') {
    return { question, spoken: '牌桌已经摆好了，打开手札，我们一起把牌抽出来。' };
  }
  const spoken =
    plainLine(last.content) ||
    (last.status === 'running' ? '正在为你看牌……' : last.error || '牌已经在桌上了。');
  return { question, spoken };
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
  const [autoShuffleId, setAutoShuffleId] = useState<string | null>(null);
  const [forceNewTopic, setForceNewTopic] = useState(false);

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

  const stageStatus = isEmpty ? '星灯点亮中' : readerStatusText;

  const [journalManual, setJournalManual] = useState(false);
  const [dismissedRitualId, setDismissedRitualId] = useState<string | null>(null);
  const activeRitualId = hasActiveDrawRitual
    ? (lastAgent?.followUps.find((fu) => fu.status === 'ritual')?.id ?? lastAgent?.id ?? 'ritual')
    : null;
  const journalOpen =
    journalManual || (activeRitualId !== null && dismissedRitualId !== activeRitualId);

  const setJournalOpen = (open: boolean): void => {
    setJournalManual(open);
    if (!open && activeRitualId) setDismissedRitualId(activeRitualId);
    if (open) setDismissedRitualId(null);
  };

  useEffect(() => {
    if (!journalOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setJournalManual(false);
        if (activeRitualId) setDismissedRitualId(activeRitualId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [journalOpen, activeRitualId]);

  useEffect(() => {
    if (!journalOpen || !scrollTarget) return;
    const el = document.getElementById(scrollTarget);
    if (!el) return;
    el.scrollIntoView({ behavior: 'auto', block: 'start' });
  }, [journalOpen, scrollTarget]);

  const utterance = currentUtterance(messages);
  const showJournalButton = !isEmpty && (messages.length > 1 || lastAgent?.status === 'done' || Boolean(lastReader));

  return (
    <div className="sanctuary-page relative h-[100dvh] w-full overflow-hidden bg-canvas text-ink">
      <SanctuaryStage mood={isEmpty ? 'idle' : readerMood} />

      <SanctuaryTopBar
        journalCount={messages.length}
        journalOpen={journalOpen}
        showNewSession={!isEmpty && isHydrated}
        newSessionDisabled={isBusy}
        needsSetup={needsSetup}
        onToggleJournal={() => setJournalOpen(!journalOpen)}
        onNewSession={() => {
          setJournalOpen(false);
          resetSession();
        }}
        onOpenSettings={openSettings}
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <section className="sanctuary-dialogue pointer-events-auto mx-auto w-full max-w-2xl" aria-live="polite">
          {!isHydrated ? (
            <div className="space-y-2 py-1" aria-busy>
              <div className="skeleton h-3 w-28" />
              <div className="skeleton h-5 w-64 max-w-full" />
            </div>
          ) : isEmpty ? (
            <>
              <p className="sanctuary-speaker">占卜师 · 倾听中</p>
              <h1 className="sanctuary-line mt-1">欢迎光临呀，坐下来聊聊吧～今晚想聊点什么？</h1>
              <div className="mt-2.5 flex gap-2 overflow-x-auto pb-0.5" role="group" aria-label="可以从这些话题开始">
                {WHISPER_TOPICS.map((topic) => (
                  <button
                    key={topic.label}
                    type="button"
                    disabled={isBusy}
                    className="sanctuary-chip shrink-0"
                    onClick={() => startTopic(topic.question)}
                  >
                    {topic.label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="sanctuary-speaker">占卜师 · {stageStatus}</p>
              {utterance.question && (
                <p className="sanctuary-question mt-1 truncate">{utterance.question}</p>
              )}
              <p className="sanctuary-line mt-1">{utterance.spoken}</p>
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                {isProposalPending && lastMsg?.role === 'agent' && (
                  <>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        actions.acceptProposal(lastMsg.id);
                        setJournalOpen(true);
                      }}
                      className="sanctuary-inline-cta"
                    >
                      开始洗牌抽牌
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => actions.changeSpread(lastMsg.id)}
                      className="link-quiet"
                    >
                      换个牌阵
                    </button>
                    <button type="button" onClick={() => setJournalOpen(true)} className="link-quiet">
                      展开牌阵提案
                    </button>
                  </>
                )}
                {hasActiveDrawRitual && (
                  <button type="button" onClick={() => setJournalOpen(true)} className="sanctuary-inline-cta">
                    打开牌桌抽牌
                  </button>
                )}
                {showJournalButton && !hasActiveDrawRitual && (
                  <button type="button" onClick={() => setJournalOpen(true)} className="link">
                    展开完整手札 ↗
                  </button>
                )}
              </div>
            </>
          )}

          {isHydrated && (
            <div className="mt-2.5">
              <Composer variant="dock" {...composerProps} />
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5 text-[11px] leading-relaxed text-ink-muted">
                {intent === 'new' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setMode((prev) => (prev === 'oracle' ? 'self' : 'oracle'));
                      setFocusSignal((n) => n + 1);
                    }}
                    className="link-quiet"
                  >
                    {mode === 'oracle' ? '改由我自己抽' : '改和占卜师对坐'}
                  </button>
                )}
                {intent === 'consult' && (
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
                    className="link-quiet"
                  >
                    直接请占卜师定牌阵
                  </button>
                )}
                {needsSetup && (
                  <button type="button" onClick={openSettings} className="link">
                    去配置 API
                  </button>
                )}
                {needsSetup && mode === 'oracle' && isEmpty && (
                  <button type="button" onClick={() => setMode('self')} className="link-quiet">
                    先自己抽牌
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <button
        type="button"
        className={`sanctuary-journal-backdrop ${journalOpen ? 'is-open' : ''}`}
        aria-label="收起手札"
        tabIndex={journalOpen ? 0 : -1}
        onClick={() => setJournalOpen(false)}
      />

      <aside
        id="sanctuary-journal"
        className={`sanctuary-journal ${journalOpen ? 'is-open' : ''}`}
        aria-hidden={!journalOpen}
        inert={!journalOpen ? true : undefined}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <p className="font-hand text-base tracking-[0.16em] text-ink">手札</p>
          <button type="button" onClick={() => setJournalOpen(false)} className="sanctuary-float-pill">
            收起手札
          </button>
        </div>
        <main
          id="main-content"
          ref={scrollBox}
          className="sanctuary-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
        >
          {isEmpty ? (
            <p className="px-2 py-6 text-center font-hand text-ink-soft">还没有写下对话。合上手札，和占卜师说第一句吧。</p>
          ) : (
            <div className="mx-auto flex max-w-3xl flex-col gap-4 pb-4">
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
          )}
        </main>
      </aside>
    </div>
  );
}
