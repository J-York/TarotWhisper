'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';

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
import './sanctuary.css';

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
  const closeJournal = useRef<HTMLButtonElement>(null);
  const scene = useRef<HTMLElement>(null);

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
  const mood = typing ? 'listening' : proposal ? 'proposing' : inRitual ? 'ritual'
    : cards.length ? 'reading' : isBusy ? 'listening' : 'idle';
  const waiting = turn?.retry ? `正在重新连接（${turn.retry.attempt} / ${turn.retry.max}）`
    : turn?.status === 'error' ? '刚才断开了，我们再试一次好吗？'
    : proposal ? '这副牌阵，你觉得合适吗？'
    : isBusy && cards.length ? '让我看看，牌和牌之间有什么联系……'
    : isBusy ? '我在听……' : '慢慢说，我在听。';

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
  }

  function submit(question: string) {
    if (isBusy || inRitual || !question) return;
    setJournalOpen(false);
    setAutoShuffleId(null);
    if (intent === 'new' && mode === 'self') chat.startRitual(question);
    else if (!canUseApi) return openSettings();
    else if (intent === 'follow-up') void chat.askFollowUp(question, config);
    else void chat.sendConsultation(question, config);
    setTyping(false);
    setDraft('');
  }

  function propose() {
    if (!canUseApi || isBusy) return;
    setJournalOpen(false);
    void chat.requestSpreadProposal(config);
  }

  function retry() {
    if (!canUseApi) return openSettings();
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
      chat.acceptSpreadProposal(agentId);
    },
    changeSpread: (agentId) => {
      setJournalOpen(false);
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

  return (
    <div className="sanctuary-page">
      <SanctuaryStage mood={mood} />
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
              <SanctuaryTable key={follow?.id ?? agent.id} agent={agent} actions={actions}
                busy={isBusy} canUseApi={canUseApi} journalOpen={journalOpen} autoShuffle={agent.id === autoShuffleId} />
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
                  onAskCard={intent === 'follow-up' && !isBusy ? prepare : undefined}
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
              <div className="table-input"
                onFocus={(e) => setTyping(e.target.tagName === 'TEXTAREA')}
                onBlur={() => setTyping(false)}>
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
