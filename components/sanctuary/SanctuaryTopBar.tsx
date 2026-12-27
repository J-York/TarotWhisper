'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';

interface SanctuaryTopBarProps {
  journalCount: number;
  journalOpen: boolean;
  showNewSession: boolean;
  newSessionDisabled: boolean;
  needsSetup: boolean;
  onToggleJournal: () => void;
  onNewSession: () => void;
  onOpenSettings: () => void;
}

/** 浮在画面上方的纸本手札小胶囊：回首页、手札、新开一局、设置 */
export function SanctuaryTopBar({
  journalCount,
  journalOpen,
  showNewSession,
  newSessionDisabled,
  needsSetup,
  onToggleJournal,
  onNewSession,
  onOpenSettings,
}: SanctuaryTopBarProps): ReactElement {
  return (
    <header className="sanctuary-topbar pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between gap-2 px-4 pt-[max(1rem,env(safe-area-inset-top))] sm:px-7 sm:pt-6">
      <Link href="/" className="sanctuary-float-pill pointer-events-auto whitespace-nowrap" aria-label="回到首页">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M15 5l-7 7 7 7" />
        </svg>
        <span>首页</span>
      </Link>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggleJournal}
          className="sanctuary-float-pill pointer-events-auto relative"
          aria-expanded={journalOpen}
          aria-controls="sanctuary-journal"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
            <path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15"/>
          </svg>
          <span>手札</span>
          {journalCount > 0 && (
            <span className="sanctuary-badge" aria-label={`${journalCount} 条记录`}>
              {journalCount > 99 ? '99+' : journalCount}
            </span>
          )}
        </button>
        {showNewSession && (
          <button
            type="button"
            onClick={onNewSession}
            disabled={newSessionDisabled}
            className="sanctuary-float-pill pointer-events-auto whitespace-nowrap"
          >
            新开一局
          </button>
        )}
        <button
          type="button"
          onClick={onOpenSettings}
          className="sanctuary-float-pill pointer-events-auto relative aspect-square justify-center !px-0"
          aria-label={needsSetup ? '设置（尚未配置）' : '设置'}
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
          </svg>

          {needsSetup && (
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-mark" aria-hidden />
          )}
        </button>
      </div>
    </header>
  );
}
