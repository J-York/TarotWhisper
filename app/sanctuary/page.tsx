'use client';

import { useCallback, useEffect, useReducer, useRef, useState, type ReactElement } from 'react';

import { useSettingsDialog } from '@/components/AppShell';
import { Composer, type ComposerIntent } from '@/components/Composer';
import { OracleLetter, type OracleLetterActions } from '@/components/OracleLetter';
import { ReaderDialogue } from '@/components/ReaderDialogue';
import { SanctuaryOpening } from '@/components/sanctuary/SanctuaryOpening';
import { SanctuaryStage } from '@/components/sanctuary/SanctuaryStage';
import { SanctuaryTable } from '@/components/sanctuary/SanctuaryTable';
import { SanctuaryTopBar } from '@/components/sanctuary/SanctuaryTopBar';
import { SpokenTurn } from '@/components/sanctuary/SpokenTurn';
import { useAgentChat, type DrawMode } from '@/hooks/useAgentChat';
import { useApiConfig } from '@/hooks/useApiConfig';
import { AMBIENT_IDLE_ACTIONS, READER_ACTIONS, type ReaderActionId } from '@/lib/sanctuary/readerActions';
import {
  detectLocalEmotion,
  isFarewellMessage,
  stripHiddenEmotionTags,
} from '@/lib/sanctuary/readerEmotion';
import {
  createInitialReaderState,
  reduceReaderState,
  type ReaderEvent,
  type ReaderMachineState,
} from '@/lib/sanctuary/readerStateMachine';
import './sanctuary.css';

function readerReducer(state: ReaderMachineState, event: ReaderEvent): ReaderMachineState {
  return reduceReaderState(state, event);
}

export default function SanctuaryPage(): ReactElement {
  const chat = useAgentChat({ faceToFace: true });
  const { messages, isHydrated, isRunning } = chat;
  const { config, isLoaded, canUseApi } = useApiConfig();
  const { openSettings } = useSettingsDialog();
  const [draft, setDraft] = useState('');
  const [preferredMode, setMode] = useState<DrawMode>('oracle');
  const [focusSignal, setFocusSignal] = useState(0);
  const [autoShuffleId, setAutoShuffleId] = useState<string | null>(null);
  const [journalOpen, setJournalOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [readerState, dispatchReader] = useReducer(readerReducer, 0, createInitialReaderState);
  const closeJournal = useRef<HTMLButtonElement>(null);
  const scene = useRef<HTMLElement>(null);
  const prevPhaseKeyRef = useRef<string>('');

  const needsSetup = isLoaded && !canUseApi;
  const mode = needsSetup ? 'self' : preferredMode;
  const last = messages.at(-1);
  const agent = last?.role === 'agent' ? last : undefined;
  const follow = agent?.followUps.at(-1);
  const proposal = agent?.status === 'ritual' && agent.ritualStage === 'proposal';
  // 选阵结果紧跟在司牌者回复之后，保留刚才说到的位置。
  const reply = proposal ? messages.at(-2) : last;
  const reader = reply?.role === 'reader' ? reply : undefined;
  const turn = follow ?? reader ?? agent;
  const isBusy = isRunning || turn?.status === 'running';
  const inRitual = !proposal && (follow ?? agent)?.status === 'ritual';
  const intent: ComposerIntent = inRitual ? 'blocked'
    : proposal ? 'proposal'
    : reader ? 'consult'
    : agent?.status === 'done' && agent.spread && agent.content ? 'follow-up' : 'new';
  const canSubmit = Boolean(draft.trim()) && !isBusy && !inRitual &&
    (canUseApi || (intent === 'new' && mode === 'self'));
  const lastQuestion = follow?.question ?? messages.findLast((m) => m.role === 'user')?.content;
  const cards = agent && !inRitual ? [...agent.drawnCards, ...(follow?.additionalCards ?? [])] : [];
  const text = follow?.interpretation ?? reader?.content ?? (proposal ? agent.spreadReason : agent?.content) ?? '';
  const waiting = turn?.retry ? `正在重新连接（${turn.retry.attempt} / ${turn.retry.max}）`
    : turn?.status === 'error' ? '刚才断开了，我们再试一次好吗？'
    : proposal ? '这副牌阵，你觉得合适吗？'
    : isBusy && cards.length ? '让我看看，牌和牌之间有什么联系……'
    : isBusy ? '我在听……' : '慢慢说，我在听。';

  // 首次进入页面时触发迎客动作（welcome -> idle）
  useEffect(() => {
    if (!isHydrated || !isLoaded) return;
    dispatchReader({ type: 'ENTER' });
  }, [isHydrated, isLoaded]);

  // 根据对话与仪式阶段驱动动作状态机（仅在阶段键真正变化时派发，翻句或重渲染绝不重播）
  const stagePhaseKey = !isHydrated || !isLoaded
    ? 'loading'
    : proposal
      ? `proposal:${agent?.id ?? ''}`
      : inRitual
        ? `ritual:${(follow ?? agent)?.ritualStage ?? 'shuffle'}:${(follow ?? agent)?.id ?? ''}`
        : isBusy && cards.length > 0
          ? `wait-interpret:${turn?.id ?? ''}`
          : cards.length > 0
            ? `reading:${agent?.id ?? ''}`
            : intent === 'consult' && reader?.status === 'done' && !isBusy
              ? `clarify:${reader.id}`
              : isBusy
                ? `busy:${turn?.id ?? ''}`
                : 'idle';

  useEffect(() => {
    if (stagePhaseKey === 'loading' || stagePhaseKey === prevPhaseKeyRef.current) return;
    prevPhaseKeyRef.current = stagePhaseKey;
    if (stagePhaseKey.startsWith('proposal:')) {
      dispatchReader({ type: 'SPREAD_PROPOSED' });
    } else if (stagePhaseKey.startsWith('wait-interpret:')) {
      dispatchReader({ type: 'WAIT_INTERPRETATION' });
    } else if (stagePhaseKey.startsWith('reading:')) {
      dispatchReader({ type: 'READING_ACTIVE' });
    } else if (stagePhaseKey.startsWith('clarify:')) {
      dispatchReader({ type: 'CLARIFY_RECEIVED' });
    }
  }, [stagePhaseKey]);

  // 低频随机触发 P2 生活化待机微动作（仅当存在可用素材且真正空闲时启用）
  useEffect(() => {
    const hasAmbient = AMBIENT_IDLE_ACTIONS.some((id) => READER_ACTIONS[id].available);
    if (
      !hasAmbient ||
      readerState.currentAction !== 'idle' ||
      readerState.queuedAction !== null ||
      isBusy ||
      typing ||
      journalOpen ||
      inRitual
    ) {
      return;
    }
    const delayMs = 18000 + Math.floor(Math.random() * 14000);
    const timer = window.setTimeout(() => {
      if (!document.hidden) {
        dispatchReader({ type: 'AMBIENT_IDLE' });
      }
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [readerState.currentAction, readerState.queuedAction, isBusy, typing, journalOpen, inRitual]);

  const handleActionEnded = useCallback((revision: number) => {
    dispatchReader({ type: 'ACTION_ENDED', revision });
  }, []);

  const handleActionFailed = useCallback((action: ReaderActionId, revision: number) => {
    dispatchReader({ type: 'ACTION_FAILED', action, revision });
  }, []);

  const handleDeckPhaseChange = useCallback((phase: 'idle' | 'shuffling' | 'picking') => {
    if (phase === 'shuffling') {
      dispatchReader({ type: 'SPREAD_CONFIRMED' });
    } else if (phase === 'picking') {
      dispatchReader({ type: 'PICK_STAGE' });
    }
  }, []);

  const handleCardPicked = useCallback(() => {
    dispatchReader({ type: 'DRAW_CARD' });
  }, []);

  const handleInspectCard = useCallback((card: unknown) => {
    if (card) {
      dispatchReader({ type: 'INSPECT_CARD' });
    }
  }, []);

  // 移动键盘弹出时，视觉视口可能比 100dvh 矮。
  useEffect(() => {
    const viewport = window.visualViewport;
    const el = scene.current;
    if (!viewport || !el) return;
    function fit() {
      if (!viewport || !el || viewport.scale !== 1) return;
      el.style.height = `${viewport.height}px`;
      el.style.top = `${viewport.offsetTop}px`;
    }
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);

  const journalTarget = follow ? `fu-${follow.id}` : agent ? `a-${agent.id}`
    : reader ? `r-${reader.id}` : last ? `q-${last.id}` : '';
  useEffect(() => {
    if (!journalOpen) return;
    const opener = document.activeElement;
    closeJournal.current?.focus();
    document.getElementById(journalTarget)?.scrollIntoView({ block: 'start' });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setJournalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, [journalOpen, journalTarget]);

  function prepare(question: string) {
    setDraft(question);
    setFocusSignal((n) => n + 1);
    dispatchReader({ type: 'TYPING_START' });
  }

  function submit(question: string) {
    if (isBusy || inRitual || !question) return;
    setJournalOpen(false);
    setAutoShuffleId(null);

    const isFollowUp = intent === 'follow-up';
    if (isFarewellMessage(question)) {
      dispatchReader({ type: 'FAREWELL' });
    } else {
      const emotion = detectLocalEmotion(question, { isFollowUp });
      dispatchReader({
        type: 'SUBMIT_QUESTION',
        emotion,
        isFollowUp,
      });
    }

    if (intent === 'new' && mode === 'self') chat.startRitual(question);
    else if (!canUseApi) return openSettings();
    else if (isFollowUp) void chat.askFollowUp(question, config);
    else void chat.sendConsultation(question, config);
    setTyping(false);
    setDraft('');
  }

  function propose() {
    if (!canUseApi || isBusy) return;
    setJournalOpen(false);
    dispatchReader({ type: 'SUBMIT_QUESTION', emotion: 'thinking' });
    void chat.requestSpreadProposal(config);
  }

  function retry() {
    if (!canUseApi) return openSettings();
    dispatchReader({ type: 'WAIT_INTERPRETATION' });
    if (reader) void chat.retryReaderMessage(reader.id, config);
    else if (agent && follow) void chat.regenerateFollowUp(agent.id, follow.id, config);
    else if (agent) void chat.regenerateAgentMessage(agent.id, config);
  }

  const actions: OracleLetterActions = {
    regenerate: (agentId) => chat.regenerateAgentMessage(agentId, config),
    regenerateFollowUp: (agentId, followUpId) => chat.regenerateFollowUp(agentId, followUpId, config),
    acceptProposal: (agentId) => {
      setJournalOpen(false);
      setAutoShuffleId(agentId);
      dispatchReader({ type: 'SPREAD_CONFIRMED' });
      chat.acceptSpreadProposal(agentId);
    },
    changeSpread: (agentId) => {
      setJournalOpen(false);
      setAutoShuffleId((prev) => (prev === agentId ? null : prev));
      chat.changeProposedSpread(agentId);
    },
    chooseSpread: (agentId, spread) => {
      dispatchReader({ type: 'SPREAD_CONFIRMED' });
      chat.chooseRitualSpread(agentId, spread);
    },
    backToSpreadChoice: chat.backToSpreadChoice,
    completeDraw: (agentId, drawn) => {
      dispatchReader({ type: 'WAIT_INTERPRETATION' });
      chat.completeRitualDraw(agentId, drawn, canUseApi ? config : undefined);
    },
    quickDraw: (agentId) => {
      dispatchReader({ type: 'DRAW_CARD' });
      chat.quickDrawOracle(agentId, config);
    },
    reveal: (agentId, all) => {
      dispatchReader({ type: 'DRAW_CARD' });
      chat.revealCards(agentId, all, canUseApi ? config : undefined);
    },
    interpret: (agentId) => {
      dispatchReader({ type: 'WAIT_INTERPRETATION' });
      chat.interpretRitual(agentId, config);
    },
    handOver: (agentId) => chat.handOverToOracle(agentId, config),
    discard: (agentId) => {
      dispatchReader({ type: 'FAREWELL' });
      chat.discardRitual(agentId);
    },
    completeFollowUpDraw: (agentId, followUpId, drawn) => {
      dispatchReader({ type: 'WAIT_INTERPRETATION' });
      chat.completeFollowUpDraw(agentId, followUpId, drawn, canUseApi ? config : undefined);
    },
    quickDrawFollowUp: (agentId, followUpId) => {
      dispatchReader({ type: 'DRAW_CARD' });
      chat.quickDrawFollowUp(agentId, followUpId, config);
    },
    revealFollowUp: (agentId, followUpId, all) => {
      dispatchReader({ type: 'DRAW_CARD' });
      chat.revealFollowUpCards(agentId, followUpId, all, canUseApi ? config : undefined);
    },
    interpretFollowUp: (agentId, followUpId) => {
      dispatchReader({ type: 'WAIT_INTERPRETATION' });
      chat.interpretFollowUp(agentId, followUpId, config);
    },
    discardFollowUp: chat.discardFollowUp,
    openSettings,
  };

  return (
    <div className="sanctuary-page">
      <SanctuaryStage
        action={readerState.currentAction}
        revision={readerState.revision}
        failedActions={readerState.failedActions}
        onActionEnded={handleActionEnded}
        onActionFailed={handleActionFailed}
      />
      <main id="main-content" className="sanctuary-scene" ref={scene} inert={journalOpen}>
        <SanctuaryTopBar
          journalCount={messages.length}
          journalOpen={journalOpen}
          showNewSession={Boolean(last)}
          newSessionDisabled={isBusy}
          needsSetup={needsSetup}
          onToggleJournal={() => setJournalOpen(true)}
          onNewSession={() => {
            setDraft('');
            setMode('oracle');
            setAutoShuffleId(null);
            dispatchReader({ type: 'FAREWELL' });
            chat.reset();
          }}
          onOpenSettings={openSettings}
        />
        <div className="sanctuary-foreground">
          <section className="sanctuary-dialogue" aria-label="牌桌对话">
            {!isHydrated || !isLoaded ? (
              <p className="sanctuary-line" aria-busy>请坐……</p>
            ) : !last ? (
              <SanctuaryOpening mode={mode} onStart={submit} />
            ) : inRitual && agent ? (
              <SanctuaryTable
                key={follow?.id ?? agent.id}
                agent={agent}
                actions={actions}
                busy={isBusy}
                canUseApi={canUseApi}
                journalOpen={journalOpen}
                autoShuffle={agent.id === autoShuffleId}
                onDeckPhaseChange={handleDeckPhaseChange}
                onCardPicked={handleCardPicked}
                onInspectCard={handleInspectCard}
              />
            ) : (
              <>
                {lastQuestion && (!cards.length || (follow && isBusy && !text)) && (
                  <p className="sanctuary-question" title={lastQuestion}>你说　{lastQuestion}</p>
                )}
                <SpokenTurn
                  key={turn?.id ?? last.id}
                  text={text}
                  waiting={waiting}
                  paused={journalOpen || typing}
                  cards={cards}
                  streaming={isBusy}
                  summaryOnly={cards.length > 0}
                  onViewFull={() => setJournalOpen(true)}
                  onAskCard={intent === 'follow-up' && !isBusy ? prepare : undefined}
                  onInspectCard={handleInspectCard}
                />
                {turn?.status === 'error' && (
                  <div className="table-actions" role="alert">
                    <span>{turn.error || '上次的回复中断了。'}</span>
                    <button className="table-choice" onClick={retry} disabled={isBusy}>重试</button>
                  </div>
                )}
                {turn?.notice && <p className="table-reason">{turn.notice}</p>}
                {proposal && agent.spread && (
                  <>
                    <p className="table-reason">
                      {agent.spread.nameCn} · {agent.spread.positions.length} 张
                      {agent.resolvedQuestion && `　${agent.resolvedQuestion}`}
                    </p>
                    <div className="table-actions">
                      <button className="table-primary" disabled={isBusy}
                        onClick={() => actions.acceptProposal(agent.id)}>开始洗牌</button>
                      {canUseApi && <button className="table-choice" disabled={isBusy}
                        onClick={() => actions.quickDraw(agent.id)}>替我抽</button>}
                      <button disabled={isBusy} onClick={() => actions.changeSpread(agent.id)}>换个牌阵</button>
                    </div>
                  </>
                )}
                {intent === 'consult' && reader?.status === 'done' && !isBusy && canUseApi && (
                  <div className="table-suggestions" aria-label="可以这样回应">
                    {reader.suggestions.map((choice) => (
                      <button className="table-choice" key={choice} onClick={() => submit(choice)}>{choice}</button>
                    ))}
                    <button className="table-choice" onClick={propose}>帮我定牌阵</button>
                  </div>
                )}
              </>
            )}

            {isHydrated && isLoaded && !inRitual && (
              <div
                className="table-input"
                onFocus={(e) => {
                  if (e.target.tagName === 'TEXTAREA') {
                    setTyping(true);
                    dispatchReader({ type: 'TYPING_START' });
                  }
                }}
                onBlur={() => {
                  setTyping(false);
                  if (!isBusy) {
                    dispatchReader({
                      type: 'TYPING_END',
                      resting: cards.length > 0 ? 'reading' : 'idle',
                    });
                  }
                }}
              >
                <Composer variant="sanctuary" value={draft} onChange={setDraft}
                  onSubmit={() => { if (canSubmit) submit(draft.trim()); }}
                  onStop={chat.cancel} intent={intent} mode={mode} onModeChange={setMode}
                  canSubmit={canSubmit} isRunning={isRunning} isBusy={isBusy} focusSignal={focusSignal} />
                {!isBusy && (needsSetup || intent === 'new') && (
                  <button className="table-mode" onClick={() => needsSetup
                    ? openSettings() : setMode(mode === 'oracle' ? 'self' : 'oracle')}>
                    {needsSetup ? '配置 API，和占卜师对谈' : mode === 'oracle' ? '我想自己抽牌' : '先和占卜师聊聊'}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </main>

      <button
        type="button"
        className={`sanctuary-journal-backdrop ${journalOpen ? 'is-open' : ''}`}
        aria-hidden
        tabIndex={-1}
        onClick={() => setJournalOpen(false)}
      />

      <aside
        id="sanctuary-journal"
        role="dialog"
        aria-modal="true"
        aria-label="手札"
        className={`sanctuary-journal ${journalOpen ? 'is-open' : ''}`}
        aria-hidden={!journalOpen}
        inert={!journalOpen ? true : undefined}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <p className="font-hand text-base tracking-[0.16em] text-ink">手札</p>
          <button ref={closeJournal} type="button" onClick={() => setJournalOpen(false)} className="sanctuary-float-pill">
            收起手札
          </button>
        </div>
        <div
          className="sanctuary-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5"
        >
          {!journalOpen ? null : !last ? (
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
                        <span className="voice-label mt-1.5">你</span>
                      </div>
                    </div>
                  );
                }

                if (msg.role === 'reader') {
                  return (
                    <div key={msg.id} className="scroll-mt-6 [&>article]:scroll-mt-6">
                      <ReaderDialogue
                        id={msg.id}
                        content={stripHiddenEmotionTags(msg.content)}
                        status={msg.status}
                        suggestions={msg.suggestions}
                        error={msg.error}
                        notice={msg.notice}
                        retry={msg.retry}
                        isLatest={index === messages.length - 1}
                        isBusy={isBusy}
                        canUseApi={canUseApi}
                        showProposeShortcut={index === messages.length - 1 && !isBusy && canUseApi}
                        onSelectSuggestion={submit}
                        onRequestSpread={propose}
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
                      onResumeDraw={() => setJournalOpen(false)}
                      actions={actions}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
