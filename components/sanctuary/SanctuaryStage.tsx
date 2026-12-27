'use client';

import { useEffect, useRef, useState, type ReactElement } from 'react';

import type { ReaderMood } from '@/components/ReaderPresence';
import {
  READER_ACTIONS,
  getActionMedia,
  type ReaderActionId,
} from '@/lib/sanctuary/readerActions';

export interface SanctuaryStageProps {
  /** Driven by the Sanctuary action state machine */
  action?: ReaderActionId;
  /** Monotonic transition revision from the state machine */
  revision?: number;
  /** Optional legacy mood prop for backwards compatibility */
  mood?: ReaderMood;
  /** Actions that previously errored at runtime so fallback avoids them */
  failedActions?: ReadonlySet<ReaderActionId>;
  /** Fired once when a one-shot clip finishes playing */
  onActionEnded?: (revision: number) => void;
  /** Fired if a clip fails to load/decode so the state machine can fall back */
  onActionFailed?: (action: ReaderActionId, revision: number) => void;
}

/** 手机竖屏与窄竖屏平板使用专用 9:16 立绘，其余视口使用 16:9 横图 */
const PORTRAIT_MQ = '(max-aspect-ratio: 4/5)';

interface SlotMeta {
  action: ReaderActionId | null;
  src: string;
  revision: number;
  loop: boolean;
}

function moodToFallbackAction(mood?: ReaderMood): ReaderActionId {
  return mood === 'proposing' || mood === 'ritual' || mood === 'reading'
    ? 'reading'
    : 'idle';
}

function configureVideoElement(video: HTMLVideoElement, loop: boolean): void {
  video.defaultMuted = true;
  video.muted = true;
  video.loop = loop;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
}

/**
 * 全屏水彩占卜师双缓冲播放器：
 * - 仅加载当前画幅（竖屏 9:16 / 横屏 16:9），绝不一次性拉取全部素材
 * - 使用 2 层固定视频槽位，新视频首帧就绪后再淡入，避免黑屏闪烁与长时间双影
 * - 按当前动作预加载最可能的下 1~2 个动作
 * - 支持页面隐藏暂停、prefers-reduced-motion 静态原画降级与加载失败自动回退
 */
export function SanctuaryStage({
  action,
  revision = 0,
  mood,
  failedActions,
  onActionEnded,
  onActionFailed,
}: SanctuaryStageProps): ReactElement {
  const requestedAction = action ?? moodToFallbackAction(mood);
  const [portrait, setPortrait] = useState<boolean | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const [videoReady, setVideoReady] = useState(false);

  const slotRefs = useRef<[HTMLVideoElement | null, HTMLVideoElement | null]>([null, null]);
  const slotMetaRef = useRef<[SlotMeta, SlotMeta]>([
    { action: null, src: '', revision: -1, loop: true },
    { action: null, src: '', revision: -1, loop: true },
  ]);
  const activeSlotRef = useRef<0 | 1>(0);
  const latestRevisionRef = useRef(revision);
  const onEndedRef = useRef(onActionEnded);
  const onFailedRef = useRef(onActionFailed);
  const reducedMotionRef = useRef(reducedMotion);

  useEffect(() => {
    latestRevisionRef.current = revision;
    onEndedRef.current = onActionEnded;
    onFailedRef.current = onActionFailed;
    reducedMotionRef.current = reducedMotion;
  }, [revision, onActionEnded, onActionFailed, reducedMotion]);

  // 1. Track active viewport orientation & reduced-motion preference
  useEffect(() => {
    const orientationMq = window.matchMedia(PORTRAIT_MQ);
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncOrientation = () => setPortrait(orientationMq.matches);
    const syncMotion = () => setReducedMotion(motionMq.matches);
    syncOrientation();
    syncMotion();
    orientationMq.addEventListener('change', syncOrientation);
    motionMq.addEventListener('change', syncMotion);
    return () => {
      orientationMq.removeEventListener('change', syncOrientation);
      motionMq.removeEventListener('change', syncMotion);
    };
  }, []);

  // Resolve current action media strictly for the active orientation
  const media = portrait === null
    ? null
    : getActionMedia(requestedAction, portrait, failedActions);
  const mediaAction = media?.action ?? null;
  const mediaSrc = media?.src ?? null;
  const mediaPoster = media?.poster ?? '';
  const mediaKind = media?.spec.kind ?? 'loop';
  const preloadKey = media ? media.preloadUrls.join('|') : '';
  const readingPose = READER_ACTIONS[mediaAction ?? requestedAction].poseGroup === 'reading';

  // 2. Targeted preload of at most 1-2 likely next actions in the active orientation
  useEffect(() => {
    if (!preloadKey || reducedMotion || typeof document === 'undefined') return;
    const urls = preloadKey.split('|').filter(Boolean);
    const links: HTMLLinkElement[] = [];
    for (const href of urls) {
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'video';
      link.href = href;
      link.dataset.sanctuaryPreload = 'true';
      document.head.appendChild(link);
      links.push(link);
    }
    return () => {
      for (const link of links) {
        link.remove();
      }
    };
  }, [preloadKey, reducedMotion]);

  // 3. Pause on page hidden or reduced-motion; unlock iOS Safari autoplay on first interaction
  useEffect(() => {
    if (portrait === null) return;
    const syncPlayback = () => {
      const activeIdx = activeSlotRef.current;
      slotRefs.current.forEach((video, idx) => {
        if (!video) return;
        const meta = slotMetaRef.current[idx as 0 | 1];
        configureVideoElement(video, meta.loop);
        if (reducedMotionRef.current || document.hidden || idx !== activeIdx || !meta.src) {
          video.pause();
        } else {
          void video.play().catch(() => {});
        }
      });
    };

    syncPlayback();
    document.addEventListener('visibilitychange', syncPlayback);
    window.addEventListener('touchstart', syncPlayback, { passive: true, once: true });
    window.addEventListener('pointerdown', syncPlayback, { passive: true, once: true });
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback);
      window.removeEventListener('touchstart', syncPlayback);
      window.removeEventListener('pointerdown', syncPlayback);
    };
  }, [portrait, reducedMotion]);

  // 4. Double-buffered swap: load incoming clip into standby slot, reveal only after first frame is ready
  useEffect(() => {
    if (portrait === null || !mediaAction || !mediaSrc) return;

    const currentIdx = activeSlotRef.current;
    const currentVideo = slotRefs.current[currentIdx];
    const currentMeta = slotMetaRef.current[currentIdx];
    const isLoop = mediaKind === 'loop';

    // If the active slot is already playing this exact loop clip, keep playing without restart!
    if (
      currentMeta.src === mediaSrc &&
      currentMeta.loop &&
      isLoop &&
      currentVideo &&
      currentVideo.error === null
    ) {
      currentMeta.revision = revision;
      currentMeta.action = mediaAction;
      if (!reducedMotion && !document.hidden) {
        void currentVideo.play().catch(() => {});
      }
      return;
    }

    const nextIdx: 0 | 1 = currentMeta.src ? (currentIdx === 0 ? 1 : 0) : currentIdx;
    const nextVideo = slotRefs.current[nextIdx];
    if (!nextVideo) return;

    let cancelled = false;
    let swapped = false;
    let guardTimer = 0;

    const commitSwap = () => {
      if (cancelled || swapped) return;
      swapped = true;
      window.clearTimeout(guardTimer);
      activeSlotRef.current = nextIdx;
      setActiveSlot(nextIdx);
      setVideoReady(true);
      const oldIdx: 0 | 1 = nextIdx === 0 ? 1 : 0;
      const oldVideo = slotRefs.current[oldIdx];
      if (oldVideo && oldIdx !== nextIdx) {
        // Let the 240ms crossfade finish before pausing the outgoing frame so it never freezes mid-fade
        window.setTimeout(() => {
          if (activeSlotRef.current !== oldIdx) {
            oldVideo.pause();
          }
        }, 260);
      }
    };

    const handleReady = () => {
      if (cancelled) return;
      if (!reducedMotionRef.current && !document.hidden) {
        void nextVideo.play().catch(() => {});
      }
      commitSwap();
    };

    const handleEnded = () => {
      if (cancelled) return;
      const meta = slotMetaRef.current[nextIdx];
      if (!meta.loop && meta.revision === latestRevisionRef.current) {
        onEndedRef.current?.(meta.revision);
      }
    };

    const handleError = () => {
      if (cancelled) return;
      window.clearTimeout(guardTimer);
      const meta = slotMetaRef.current[nextIdx];
      if (meta.action) {
        onFailedRef.current?.(meta.action, meta.revision);
      }
    };

    slotMetaRef.current[nextIdx] = {
      action: mediaAction,
      src: mediaSrc,
      revision,
      loop: isLoop,
    };

    configureVideoElement(nextVideo, isLoop);
    nextVideo.poster = mediaPoster;
    nextVideo.addEventListener('loadeddata', handleReady, { once: true });
    nextVideo.addEventListener('playing', handleReady, { once: true });
    nextVideo.addEventListener('ended', handleEnded);
    nextVideo.addEventListener('error', handleError, { once: true });

    // If same src (e.g. re-triggering a one-shot like nod), rewind cleanly instead of refetching
    if (nextVideo.getAttribute('src') === mediaSrc && nextVideo.readyState >= 2) {
      try {
        nextVideo.currentTime = 0;
      } catch {
        // ignore seek errors on unready media
      }
      handleReady();
    } else {
      nextVideo.setAttribute('src', mediaSrc);
      nextVideo.load();
      if (!reducedMotion && !document.hidden) {
        void nextVideo.play().catch(() => {});
      }
      // Safety guard for slow networks so a one-shot never hangs silently
      guardTimer = window.setTimeout(() => {
        if (!cancelled && !swapped && nextVideo.readyState >= 1) {
          commitSwap();
        }
      }, 450);
    }

    return () => {
      cancelled = true;
      window.clearTimeout(guardTimer);
      nextVideo.removeEventListener('loadeddata', handleReady);
      nextVideo.removeEventListener('playing', handleReady);
      nextVideo.removeEventListener('ended', handleEnded);
      nextVideo.removeEventListener('error', handleError);
    };
  }, [portrait, mediaAction, mediaSrc, mediaPoster, mediaKind, revision, reducedMotion]);

  const showVideos = portrait !== null && !reducedMotion;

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
            className={`sanctuary-stage-img ${readingPose ? '' : 'is-visible'}`}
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
            className={`sanctuary-stage-img ${readingPose ? 'is-visible' : ''}`}
          />
        </picture>
        {showVideos && (
          <>
            <video
              ref={(el) => { slotRefs.current[0] = el; }}
              className={`sanctuary-stage-video ${videoReady && activeSlot === 0 ? 'is-visible' : ''}`}
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
            />
            <video
              ref={(el) => { slotRefs.current[1] = el; }}
              className={`sanctuary-stage-video ${videoReady && activeSlot === 1 ? 'is-visible' : ''}`}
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
          <i
            key={i}
            style={{
              left: `${(i * 37 + 3) % 100}%`,
              animationDelay: `-${i * 2.7}s`,
              animationDuration: `${11 + (i % 5) * 2}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
