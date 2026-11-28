import type { ReactElement } from 'react';

export type ReaderMood = 'idle' | 'listening' | 'proposing' | 'ritual' | 'reading';

export interface ReaderPresenceProps {
  mood: ReaderMood;
  compact?: boolean;
  statusText?: string;
  className?: string;
}

const MOOD_LABELS: Record<ReaderMood, string> = {
  idle: '烛火正明',
  listening: '正在倾听',
  proposing: '为你择定牌阵',
  ritual: '静候你抽牌',
  reading: '正在细读牌面',
};

function ReaderMedallionSvg({ mood, className = '' }: { mood: ReaderMood; className?: string }): ReactElement {
  const isLit = mood !== 'idle';

  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      aria-hidden
    >
      {/* 双线印框 */}
      <circle cx="32" cy="32" r="28" stroke="var(--line-strong)" strokeWidth="1" />
      <circle
        cx="32"
        cy="32"
        r="24.5"
        stroke="var(--accent)"
        strokeWidth="1.15"
        strokeOpacity={isLit ? 0.82 : 0.65}
      />
      <path
        d="M32 4v3M32 57v3M4 32h3M57 32h3"
        stroke="var(--line-strong)"
        strokeWidth="1"
        strokeLinecap="round"
      />

      {/* 纱幕拱门 */}
      <path
        d="M19 47V30a13 13 0 0 1 26 0v17"
        stroke="var(--ink)"
        strokeWidth="1.15"
        strokeOpacity="0.6"
        strokeLinecap="round"
      />
      <path d="M16 47h32" stroke="var(--line-strong)" strokeWidth="1.1" strokeLinecap="round" />

      {/* 蚀刻新月与微星 */}
      <path
        d="M27.5 18.2a5.4 5.4 0 1 0 6.1 8 4.3 4.3 0 1 1-6.1-8Z"
        fill="var(--ink)"
        fillOpacity="0.82"
      />
      <path
        d="M39.2 19.6l.75 2.05L42 22.4l-2.05.75-.75 2.05-.75-2.05-2.05-.75 2.05-.75Z"
        fill="var(--accent)"
      />

      {/* 案前静烛 */}
      <rect
        x="29.5"
        y="37.5"
        width="5"
        height="9.5"
        rx="1"
        fill="var(--surface)"
        stroke="var(--ink)"
        strokeWidth="1.15"
      />
      <path d="M32 35.4v2.1" stroke="var(--ink)" strokeWidth="1" strokeLinecap="round" />
      <path
        d="M32 27.6c2.2 2.4 3 4.3 3 5.7a3 3 0 0 1-6 0c0-1.4.8-3.3 3-5.7Z"
        fill="var(--accent)"
      />
      <path
        d="M32 30.3c1 1.2 1.4 2.1 1.4 2.8a1.4 1.4 0 0 1-2.8 0c0-.7.4-1.6 1.4-2.8Z"
        fill="var(--surface)"
        fillOpacity="0.92"
      />
    </svg>
  );
}

/** 司牌者 · 案前雾灯徽记与状态 */
export function ReaderPresence({
  mood,
  compact = false,
  statusText,
  className = '',
}: ReaderPresenceProps): ReactElement {
  const label = statusText ?? MOOD_LABELS[mood];
  const isActive = mood !== 'idle';

  if (compact) {
    return (
      <div className={`inline-flex items-center gap-2.5 ${className}`} data-mood={mood}>
        <span className="reader-emblem h-8 w-8 shrink-0">
          <ReaderMedallionSvg mood={mood} className="h-6 w-6" />
        </span>
        <span className="flex items-center gap-2 text-[13px]">
          <span className="font-medium tracking-wide text-ink">司牌者</span>
          <span className="h-3 w-px bg-line-strong" aria-hidden />
          <span className="inline-flex items-center gap-1.5 text-ink-soft" role="status">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isActive ? 'anim-pulse bg-accent' : 'bg-accent/70'
              }`}
              aria-hidden
            />
            <span>{label}</span>
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-4 ${className}`} data-mood={mood}>
      <div className="candle-glow shrink-0">
        <div className="reader-emblem h-14 w-14 md:h-16 md:w-16">
          <ReaderMedallionSvg mood={mood} className="h-11 w-11 md:h-12 md:w-12" />
        </div>
      </div>
      <div className="min-w-0">
        <p className="font-serif text-base font-semibold tracking-wider text-ink md:text-[17px]">
          司牌者 · 雾灯
        </p>
        {statusText && (
          <p className="mt-0.5 font-hand text-[15px] leading-snug text-ink-soft">
            {statusText}
          </p>
        )}
      </div>
    </div>
  );
}
