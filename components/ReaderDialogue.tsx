'use client';

import type { ReactElement } from 'react';

import { InterpretationBody } from '@/components/Interpretation';
import type { RetryState } from '@/lib/api/stream-client';

export interface ReaderDialogueProps {
  id: string;
  content: string;
  status: 'running' | 'done' | 'error';
  suggestions: string[];
  error: string | null;
  notice?: string | null;
  retry?: RetryState | null;
  isLatest: boolean;
  isBusy: boolean;
  canUseApi: boolean;
  showProposeShortcut: boolean;
  onSelectSuggestion: (text: string) => void;
  onRequestSpread: () => void;
  onRetry: () => void;
  onOpenSettings: () => void;
}

/** 司牌者的当面低语与追问回应 */
export function ReaderDialogue({
  id,
  content,
  status,
  suggestions,
  error,
  notice,
  retry,
  isLatest,
  isBusy,
  canUseApi,
  showProposeShortcut,
  onSelectSuggestion,
  onRequestSpread,
  onRetry,
  onOpenSettings,
}: ReaderDialogueProps): ReactElement {
  const showInteractiveTail = status === 'done' && isLatest && !isBusy;
  const hasSuggestions = suggestions.length > 0;
  const hasProposeShortcut = showProposeShortcut && canUseApi;

  return (
    <article id={id ? `r-${id}` : undefined} className="reader-speech anim-rise">
      <div className="flex items-start gap-3">
        <span className="reader-label mt-1" aria-hidden>
          司牌
        </span>

        <div className="min-w-0 flex-1">
          {content ? (
            <InterpretationBody
              content={content}
              streaming={status === 'running'}
              signed={false}
            />
          ) : status === 'running' ? (
            <div className="flex items-center gap-3 py-1.5" role="status">
              <span className="flex gap-1.5" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="anim-pulse h-1.5 w-1.5 rounded-full bg-accent"
                    style={{ animationDelay: `${i * 220}ms` }}
                  />
                ))}
              </span>
              <span className="font-hand text-[17px] text-ink-soft">
                {retry ? `连接中断，正在重试（${retry.attempt} / ${retry.max}）` : '占卜师正在倾听…'}
              </span>
            </div>
          ) : null}

          {notice && status !== 'running' && (
            <p className="anim-fade mt-4 border-l-2 border-line-strong pl-3 text-[13px] leading-relaxed text-ink-muted">
              {notice}
            </p>
          )}

          {status === 'error' && (
            <div
              role="alert"
              className={`anim-fade rounded-md border border-line border-l-[3px] border-l-accent bg-accent-soft/50 px-4 py-3 ${
                content ? 'mt-4' : ''
              }`}
            >
              <p className="text-sm font-semibold text-accent-strong">
                {content ? '话还没说完就断开了' : '一时没能听清你的话'}
              </p>
              {error && (
                <p className="mt-1 text-sm leading-relaxed text-ink-soft">{error}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onRetry}
                  className="btn btn-secondary h-8 px-3.5 text-[13px]"
                >
                  重新倾听
                </button>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="btn btn-ghost h-8 px-3 text-[13px]"
                >
                  去配置
                </button>
              </div>
            </div>
          )}

          {showInteractiveTail && (hasSuggestions || hasProposeShortcut) && (
            <div className="anim-fade mt-4 flex flex-col gap-3 border-t border-dashed border-line pt-3.5">
              {hasSuggestions && (
                <div className="flex flex-wrap gap-2" role="group" aria-label="你可以这样接着说">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => onSelectSuggestion(suggestion)}
                      className="whisper-chip"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}

              {hasProposeShortcut && (
                <div>
                  <button
                    type="button"
                    onClick={onRequestSpread}
                    className="link text-[13px]"
                  >
                    直接请占卜师定牌阵 →
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
