'use client';

import { useEffect, useRef, type ReactElement } from 'react';

import type { ReaderMood } from '@/components/ReaderPresence';

interface SanctuaryStageProps {
  mood: ReaderMood;
}

/** 占卜师进入“牌桌工作”状态时换成举起塔罗牌的画面 */
function isReadingPose(mood: ReaderMood): boolean {
  return mood === 'proposing' || mood === 'ritual' || mood === 'reading';
}

/** 手绘书页插图：暖色水彩占卜师，随对话阶段在待机与读牌之间淡入淡出 */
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
          src="/sanctuary/reader-idle.webp?v=3"
          alt=""
          decoding="async"
          fetchPriority="high"
          className={`sanctuary-stage-img ${reading ? '' : 'is-visible'}`}
        />
        {/* eslint-disable-next-line @next/next/no-img-element -- 静态装饰立绘，已预压缩为 webp */}
        <img
          src="/sanctuary/reader-reading.webp?v=3"
          alt=""
          decoding="async"
          className={`sanctuary-stage-img ${reading ? 'is-visible' : ''}`}
        />
        <video
          ref={idleVideoRef}
          className="sanctuary-stage-video is-visible"
          src="/sanctuary/reader-idle.mp4?v=3"
          poster="/sanctuary/reader-idle.webp?v=3"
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
          src="/sanctuary/reader-reading.mp4?v=3"
          poster="/sanctuary/reader-reading.webp?v=3"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
