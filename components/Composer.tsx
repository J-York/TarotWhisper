'use client';

import { useEffect, useRef, type ReactElement } from 'react';

import type { DrawMode } from '@/hooks/useAgentChat';

/** 下一次发送会发生什么 */
export type ComposerIntent = 'new' | 'consult' | 'proposal' | 'follow-up' | 'blocked';

interface ComposerProps {
  variant: 'hero' | 'dock' | 'sanctuary';
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  intent: ComposerIntent;
  mode: DrawMode;
  onModeChange: (mode: DrawMode) => void;
  /** 当前能否发送（内容、API、运行状态都已考虑） */
  canSubmit: boolean;
  /** 正在生成：显示停止按钮 */
  isRunning: boolean;
  /** 别处的回合仍在生成（例如离开页面后又回来），此时不能发送也无法停止 */
  isBusy: boolean;
  focusSignal?: number;
}

const MODE_HINTS: Record<DrawMode, { hint: string; switchLead: string; switchLabel: string; nextMode: DrawMode }> = {
  oracle: {
    hint: '先和占卜师面对面聊聊，理清念头后再择定牌阵、陪你亲手抽牌。',
    switchLead: '想直接自己选阵抽牌？',
    switchLabel: '改由我自己抽',
    nextMode: 'self',
  },
  self: {
    hint: '你来选牌阵、亲手洗牌抽牌，抽完后请神谕解读。',
    switchLead: '想先和占卜师聊聊理清思绪？',
    switchLabel: '改和占卜师对坐',
    nextMode: 'oracle',
  },
};

function placeholderFor(intent: ComposerIntent, mode: DrawMode, isBusy: boolean): string {
  if (isBusy) return '占卜师正在倾听或回信…';
  if (intent === 'blocked') return '先把这次的牌抽完，或者放弃后再提问';
  if (intent === 'consult') return '继续对占卜师说，或点上方的话接着聊…';
  if (intent === 'proposal') return '想补充细节、调整问题或换个方向？直接告诉我…';
  if (intent === 'follow-up') return '继续追问这次占卜…';
  return mode === 'self'
    ? '写下你的问题，然后亲手洗牌、抽牌'
    : '不必想得太完整，先说说此刻心里最牵动你的事…';
}

function submitLabelFor(intent: ComposerIntent, mode: DrawMode): string {
  switch (intent) {
    case 'consult':
      return '回应';
    case 'proposal':
      return '继续说说';
    case 'follow-up':
      return '追问';
    case 'blocked':
    case 'new':
      return mode === 'self' ? '开始抽牌' : '坐下聊聊';
  }
}

export function Composer({
  variant,
  value,
  onChange,
  onSubmit,
  onStop,
  intent,
  mode,
  onModeChange,
  canSubmit,
  isRunning,
  isBusy,
  focusSignal = 0,
}: ComposerProps): ReactElement {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const isDock = variant !== 'hero';
  const inputDisabled = isBusy || intent === 'blocked';

  // 底栏输入框随内容长高；清空后复原
  useEffect(() => {
    const el = inputRef.current;
    if (!isDock || !el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [value, isDock]);

  useEffect(() => {
    if (focusSignal > 0) inputRef.current?.focus();
  }, [focusSignal]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    // 输入法组字时的回车只是确认候选词
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSubmit) onSubmit();
    }
  };

  const submitLabel = submitLabelFor(intent, mode);
  const modeCopy = MODE_HINTS[mode];

  if (!isDock) {
    return (
      <div>
        <div className="panel px-5 pb-5 pt-4 md:px-7 md:pb-6 md:pt-5">
          <label htmlFor="oracle-question" className="sr-only">
            你的问题
          </label>
          <textarea
            id="oracle-question"
            ref={inputRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholderFor(intent, mode, isBusy)}
            disabled={inputDisabled}
            rows={3}
            spellCheck={false}
            className="ruled field-bare block w-full resize-none font-hand text-[19px] text-voice md:text-xl"
          />
          <div className="mt-4 flex items-center justify-between gap-3">
            <span className="hidden text-xs text-ink-muted md:inline">
              Enter 发送 · Shift + Enter 换行
            </span>
            <button
              type="button"
              onClick={onSubmit}
              disabled={!canSubmit}
              className="btn btn-primary ml-auto h-11 px-6"
            >
              {submitLabel}
            </button>
          </div>
        </div>
        <p className="mt-3 text-[13px] leading-relaxed text-ink-muted">
          <span>{modeCopy.hint}</span>{' '}
          <span className="inline-block">
            {modeCopy.switchLead}
            <button
              type="button"
              onClick={() => onModeChange(modeCopy.nextMode)}
              className="link ml-1"
            >
              {modeCopy.switchLabel}
            </button>
          </span>
        </p>
      </div>
    );
  }

  const immersive = variant === 'sanctuary';
  const hint = isBusy ? '请稍等片刻…'
    : intent === 'follow-up' ? '还有什么想问我的？'
    : intent === 'proposal' ? '想调整问题？告诉我吧…'
    : intent === 'consult' ? '想接着说点什么？'
    : mode === 'self' ? '写下你想问的事…' : '对我说说你的心事…';

  return (
    <div className="field-shell flex items-end gap-2 py-1.5 pl-4 pr-1.5">
      <label htmlFor="oracle-dock-input" className="sr-only">
        {intent === 'follow-up'
          ? '追问'
          : intent === 'consult' || intent === 'proposal'
            ? '对占卜师说'
            : '你的问题'}
      </label>
      <textarea
        id="oracle-dock-input"
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={immersive ? hint : placeholderFor(intent, mode, isBusy)}
        disabled={inputDisabled}
        rows={1}
        spellCheck={false}
        className="field-bare max-h-40 min-h-9 flex-1 resize-none py-1.5 font-hand text-[17px] leading-relaxed text-voice disabled:cursor-not-allowed"
      />
      {isRunning ? (
        <button type="button" onClick={onStop} className="btn btn-secondary h-9 shrink-0 px-4 text-sm">
          停止
        </button>
      ) : (
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className="btn btn-primary h-9 shrink-0 px-4 text-sm"
        >
          {immersive && submitLabel !== '开始抽牌' ? (
            <>
              <span className="sr-only">{submitLabel}</span>
              <svg viewBox="0 0 24 24" width="21" height="21" stroke="currentColor" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 20V4m-7 7 7-7 7 7" />
              </svg>
            </>
          ) : submitLabel}
        </button>
      )}
    </div>
  );
}
