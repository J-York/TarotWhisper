'use client';

import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react';

import type { ReaderMood } from '@/components/ReaderPresence';

interface SanctuaryStageProps {
  mood: ReaderMood;
}

/** 固定的星星位置，避免服务端与客户端随机数不一致 */
const STARS: { left: number; top: number; size: number; delay: number; duration: number }[] = [
  { left: 5, top: 12, size: 7, delay: 0, duration: 3.4 },
  { left: 12, top: 30, size: 5, delay: 1.2, duration: 4.1 },
  { left: 18, top: 8, size: 6, delay: 2.1, duration: 3.8 },
  { left: 27, top: 22, size: 4, delay: 0.6, duration: 4.6 },
  { left: 34, top: 6, size: 5, delay: 1.8, duration: 3.2 },
  { left: 66, top: 7, size: 6, delay: 0.9, duration: 4.3 },
  { left: 73, top: 20, size: 4, delay: 2.6, duration: 3.6 },
  { left: 81, top: 10, size: 7, delay: 0.3, duration: 4.0 },
  { left: 88, top: 28, size: 5, delay: 1.5, duration: 3.5 },
  { left: 94, top: 16, size: 6, delay: 2.3, duration: 4.4 },
  { left: 9, top: 52, size: 4, delay: 1.0, duration: 3.9 },
  { left: 91, top: 50, size: 4, delay: 2.0, duration: 4.2 },
];

/** 占卜师进入“牌桌工作”状态时换成俯身读牌的立绘 */
function isReadingPose(mood: ReaderMood): boolean {
  return mood === 'proposing' || mood === 'ritual' || mood === 'reading';
}

/** 沉浸舞台：星灯小屋里坐在桌对面的可爱占卜师，随对话阶段切换神态 */
export function SanctuaryStage({ mood }: SanctuaryStageProps): ReactElement {
  const reading = isReadingPose(mood);
  const idleVideoRef = useRef<HTMLVideoElement>(null);
  const readingVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      for (const video of [idleVideoRef.current, readingVideoRef.current]) {
        if (!video) continue;
        video.defaultMuted = true;
        video.muted = true;
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        if (mq.matches) {
          video.pause();
        } else {
          void video.play().catch(() => {});
        }
      }
    };
    sync();
    const unlock = () => sync();
    mq.addEventListener('change', sync);
    window.addEventListener('touchstart', unlock, { passive: true, once: true });
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    return () => {
      mq.removeEventListener('change', sync);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('pointerdown', unlock);
    };
  }, []);

  return (
    <div className="sanctuary-stage" aria-hidden>
      <div className="sanctuary-stage-frame">
        {/* eslint-disable-next-line @next/next/no-img-element -- 静态装饰立绘，已预压缩为 webp */}
        <img
          src="/sanctuary/reader-idle.webp"
          alt=""
          decoding="async"
          fetchPriority="high"
          className={`sanctuary-stage-img ${reading ? '' : 'is-visible'}`}
        />
        {/* eslint-disable-next-line @next/next/no-img-element -- 静态装饰立绘，已预压缩为 webp */}
        <img
          src="/sanctuary/reader-reading.webp"
          alt=""
          decoding="async"
          className={`sanctuary-stage-img ${reading ? 'is-visible' : ''}`}
        />
        <video
          ref={idleVideoRef}
          className="sanctuary-stage-video is-visible"
          src="/sanctuary/reader-idle.mp4?v=2"
          poster="/sanctuary/reader-idle.webp"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
        />
        <video
          ref={readingVideoRef}
          className={`sanctuary-stage-video ${reading ? 'is-visible' : ''}`}
          src="/sanctuary/reader-reading.mp4?v=2"
          poster="/sanctuary/reader-reading.webp"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
        />
      </div>
      <div className="sanctuary-candle" />
      <div className="sanctuary-dust">
        {STARS.map((d, i) => (
          <span
            key={i}
            style={
              {
                left: `${d.left}%`,
                top: `${d.top}%`,
                width: d.size,
                height: d.size,
                animationDelay: `${d.delay}s`,
                animationDuration: `${d.duration}s`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      <div className="sanctuary-vignette" />
    </div>
  );
}
