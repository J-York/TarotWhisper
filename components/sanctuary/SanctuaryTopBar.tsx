'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';

interface SanctuaryTopBarProps {
  statusText: string;
  showNewSession: boolean;
  newSessionDisabled: boolean;
  needsSetup: boolean;
  onNewSession: () => void;
  onOpenSettings: () => void;
}

/** 极简浮层顶栏：回到经典视图、占卜师状态、新起一局、API 配置 */
export function SanctuaryTopBar({
  statusText,
  showNewSession,
  newSessionDisabled,
  needsSetup,
  onNewSession,
  onOpenSettings,
}: SanctuaryTopBarProps): ReactElement {
  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 px-3 pt-[max(0.625rem,env(safe-area-inset-top))] sm:px-5">
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1">
          <Link href="/" className="sanctuary-topbtn" aria-label="回到经典视图">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
            <span>经典视图</span>
          </Link>
        </div>

        <p className="sanctuary-pill pointer-events-auto max-w-[46vw] truncate" role="status" aria-live="polite">
          <span className="sanctuary-pill-dot" aria-hidden />
          <span className="truncate">{statusText}</span>
        </p>

        <div className="pointer-events-auto flex items-center gap-0.5 sm:gap-1">
          {showNewSession && (
            <button
              type="button"
              onClick={onNewSession}
              disabled={newSessionDisabled}
              className="sanctuary-topbtn"
            >
              新起一局
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="sanctuary-topbtn relative"
            aria-label={needsSetup ? 'API 配置（尚未配置）' : 'API 配置'}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
            </svg>
            <span className="hidden sm:inline">配置</span>
            {needsSetup && (
              <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-accent" aria-hidden />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
