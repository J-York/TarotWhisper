'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';

import type { ReaderMood } from '@/components/ReaderPresence';

interface SanctuaryStageProps {
  mood: ReaderMood;
}

/** 手机竖屏与窄竖屏平板使用专用 9:16 立绘，其余视口使用 16:9 横图 */
const PORTRAIT_MQ = '(max-aspect-ratio: 4/5)';

/** 占卜师进入“牌桌工作”状态时换成举起塔罗牌的画面 */
function isReadingPose(mood: ReaderMood): boolean {
  return mood === 'proposing' || mood === 'ritual' || mood === 'reading';
}

/** 全屏水彩占卜师：竖屏用 9:16，横屏用 16:9，随对话阶段在待机与读牌之间淡入淡出 */
export function SanctuaryStage({ mood }: SanctuaryStageProps): ReactElement {
  const reading = isReadingPose(mood);
  const idleVideoRef = useRef<HTMLVideoElement>(null);
  const readingVideoRef = useRef<HTMLVideoElement>(null);
  const [portrait, setPortrait] = useState<boolean | null>(null);

  useEffect(() => {
    const mq = window.matchMedia(PORTRAIT_MQ);
    const sync = () => setPortrait(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (portrait === null) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      for (const video of [idleVideoRef.current, readingVideoRef.current]) {
        if (!video) continue;
        video.defaultMuted = true;
        video.muted = true;
        video.setAttribute('muted', '');
        video.setAttribute('playsinline', '');
        video.setAttribute('webkit-playsinline', '');
        if (mq.matches || document.hidden || video !== (reading ? readingVideoRef.current : idleVideoRef.current)) {
          video.pause();
        } else {
          void video.play().catch(() => {});
        }
      }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    const unlock = () => sync();
    mq.addEventListener('change', sync);
    window.addEventListener('touchstart', unlock, { passive: true, once: true });
    window.addEventListener('pointerdown', unlock, { passive: true, once: true });
    return () => {
      mq.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      window.removeEventListener('touchstart', unlock);
      window.removeEventListener('pointerdown', unlock);
    };
  }, [portrait, reading]);

  const idlePoster = portrait
    ? '/sanctuary/reader-idle-portrait.webp?v=4'
    : '/sanctuary/reader-idle.webp?v=3';
  const readingPoster = portrait
    ? '/sanctuary/reader-reading-portrait.webp?v=4'
    : '/sanctuary/reader-reading.webp?v=3';
  const idleVideo = portrait
    ? '/sanctuary/reader-idle-portrait.mp4?v=4'
    : '/sanctuary/reader-idle.mp4?v=3';
  const readingVideo = portrait
    ? '/sanctuary/reader-reading-portrait.mp4?v=4'
    : '/sanctuary/reader-reading.mp4?v=3';

  return (
    <div className="sanctuary-stage" aria-hidden>
      <div className="sanctuary-stage-frame">
        <picture>
          <source
            media={PORTRAIT_MQ}
            srcSet="/sanctuary/reader-idle-portrait.webp?v=4"
          />
          <img
            src="/sanctuary/reader-idle.webp?v=3"
            alt=""
            decoding="async"
            fetchPriority="high"
            className={`sanctuary-stage-img ${reading ? '' : 'is-visible'}`}
          />
        </picture>
        <picture>
          <source
            media={PORTRAIT_MQ}
            srcSet="/sanctuary/reader-reading-portrait.webp?v=4"
          />
          <img
            src="/sanctuary/reader-reading.webp?v=3"
            alt=""
            decoding="async"
            className={`sanctuary-stage-img ${reading ? 'is-visible' : ''}`}
          />
        </picture>
        {portrait !== null && (
          <>
            <video
              key={`idle-${portrait ? 'p' : 'l'}`}
              ref={idleVideoRef}
              className="sanctuary-stage-video is-visible"
              src={idleVideo}
              poster={idlePoster}
              loop
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
            />
            <video
              key={`reading-${portrait ? 'p' : 'l'}`}
              ref={readingVideoRef}
              className={`sanctuary-stage-video ${reading ? 'is-visible' : ''}`}
              src={readingVideo}
              poster={readingPoster}
              loop
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
            />
          </>
        )}
      </div>
      <div className="sanctuary-scrim-top" />
      <div className="sanctuary-motes">
        {Array.from({ length: 14 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 37 + 3) % 100}%`, animationDelay: `-${i * 2.7}s`, animationDuration: `${11 + i % 5 * 2}s` }} />
        ))}
      </div>
    </div>
  );
}
