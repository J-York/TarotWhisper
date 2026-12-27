/**
 * Canonical manifest for all 17 Sanctuary reader actions (Base + P0 + P1 + P2).
 *
 * Verified on-disk clips (available: true):
 * - Base loops: idle, reading
 * - P0 core: listening, thinking, nod
 * - P2 ambient: idle-window
 *
 * Remaining 11 action slots are pre-wired with clean fallback chains and posters;
 * adding verified clips later only requires placing the encoded MP4s in
 * `public/sanctuary/` and flipping `available: true` here.
 */

export type ReaderActionId =
  // Base loops (existing baseline — never overwrite or delete)
  | 'idle'
  | 'reading'
  // P0 core actions
  | 'listening'
  | 'thinking'
  | 'idle-to-reading'
  | 'reading-to-idle'
  | 'nod'
  // P1 ritual & emotion actions
  | 'shuffle'
  | 'offer'
  | 'observe'
  | 'comfort'
  | 'smile'
  // P2 ambient life actions
  | 'welcome'
  | 'farewell'
  | 'idle-tea'
  | 'idle-hair'
  | 'idle-window';

export type ReaderPoseGroup = 'idle' | 'reading';
export type ReaderActionKind = 'loop' | 'oneshot';

export interface ReaderActionSpec {
  id: ReaderActionId;
  kind: ReaderActionKind;
  /** Pose group at the start of the clip */
  poseGroup: ReaderPoseGroup;
  /** Pose group at the end of the clip (defaults to poseGroup) */
  endPoseGroup: ReaderPoseGroup;
  /** True only when verified MP4 assets exist on disk for both orientations */
  available: boolean;
  portraitSrc: string;
  landscapeSrc: string;
  portraitPoster: string;
  landscapePoster: string;
  /** Graceful fallback when this action is unavailable or fails to load */
  fallbackAction: ReaderActionId;
  /** Up to 2 most likely next actions to preload for the active orientation */
  preloadNext: readonly ReaderActionId[];
}

const IDLE_PORTRAIT_POSTER = '/sanctuary/reader-idle-portrait.webp?v=4';
const IDLE_LANDSCAPE_POSTER = '/sanctuary/reader-idle.webp?v=3';
const READING_PORTRAIT_POSTER = '/sanctuary/reader-reading-portrait.webp?v=4';
const READING_LANDSCAPE_POSTER = '/sanctuary/reader-reading.webp?v=3';

export const READER_ACTIONS: Record<ReaderActionId, ReaderActionSpec> = {
  idle: {
    id: 'idle',
    kind: 'loop',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: true,
    portraitSrc: '/sanctuary/reader-idle-portrait.mp4?v=4',
    landscapeSrc: '/sanctuary/reader-idle.mp4?v=3',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['listening', 'nod'],
  },
  reading: {
    id: 'reading',
    kind: 'loop',
    poseGroup: 'reading',
    endPoseGroup: 'reading',
    available: true,
    portraitSrc: '/sanctuary/reader-reading-portrait.mp4?v=4',
    landscapeSrc: '/sanctuary/reader-reading.mp4?v=3',
    portraitPoster: READING_PORTRAIT_POSTER,
    landscapePoster: READING_LANDSCAPE_POSTER,
    fallbackAction: 'reading',
    preloadNext: ['reading-to-idle', 'observe'],
  },
  listening: {
    id: 'listening',
    kind: 'loop',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: true,
    portraitSrc: '/sanctuary/reader-listening-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-listening.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['nod', 'thinking'],
  },
  thinking: {
    id: 'thinking',
    kind: 'loop',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: true,
    portraitSrc: '/sanctuary/reader-thinking-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-thinking.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['idle-to-reading', 'listening'],
  },
  'idle-to-reading': {
    id: 'idle-to-reading',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'reading',
    available: false,
    portraitSrc: '/sanctuary/reader-idle-to-reading-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-idle-to-reading.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'reading',
    preloadNext: ['reading', 'shuffle'],
  },
  'reading-to-idle': {
    id: 'reading-to-idle',
    kind: 'oneshot',
    poseGroup: 'reading',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-reading-to-idle-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-reading-to-idle.mp4?v=2',
    portraitPoster: READING_PORTRAIT_POSTER,
    landscapePoster: READING_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['listening', 'idle'],
  },
  nod: {
    id: 'nod',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: true,
    portraitSrc: '/sanctuary/reader-nod-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-nod.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['thinking', 'listening'],
  },

  // P1 — ritual & emotion (pending verified clips; graceful fallbacks active)
  shuffle: {
    id: 'shuffle',
    kind: 'loop',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-shuffle-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-shuffle.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'thinking',
    preloadNext: ['offer', 'idle-to-reading'],
  },
  offer: {
    id: 'offer',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'reading',
    available: false,
    portraitSrc: '/sanctuary/reader-offer-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-offer.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'listening',
    preloadNext: ['observe', 'reading'],
  },
  observe: {
    id: 'observe',
    kind: 'loop',
    poseGroup: 'reading',
    endPoseGroup: 'reading',
    available: false,
    portraitSrc: '/sanctuary/reader-observe-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-observe.mp4?v=2',
    portraitPoster: READING_PORTRAIT_POSTER,
    landscapePoster: READING_LANDSCAPE_POSTER,
    fallbackAction: 'reading',
    preloadNext: ['reading', 'reading-to-idle'],
  },
  comfort: {
    id: 'comfort',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-comfort-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-comfort.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'listening',
    preloadNext: ['listening', 'thinking'],
  },
  smile: {
    id: 'smile',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-smile-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-smile.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'nod',
    preloadNext: ['listening', 'thinking'],
  },

  // P2 — ambient life (idle-window verified; others pending verified clips)
  welcome: {
    id: 'welcome',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-welcome-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-welcome.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['idle', 'listening'],
  },
  farewell: {
    id: 'farewell',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-farewell-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-farewell.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['idle'],
  },
  'idle-tea': {
    id: 'idle-tea',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-idle-tea-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-idle-tea.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['idle'],
  },
  'idle-hair': {
    id: 'idle-hair',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: false,
    portraitSrc: '/sanctuary/reader-idle-hair-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-idle-hair.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['idle'],
  },
  'idle-window': {
    id: 'idle-window',
    kind: 'oneshot',
    poseGroup: 'idle',
    endPoseGroup: 'idle',
    available: true,
    portraitSrc: '/sanctuary/reader-idle-window-portrait.mp4?v=2',
    landscapeSrc: '/sanctuary/reader-idle-window.mp4?v=2',
    portraitPoster: IDLE_PORTRAIT_POSTER,
    landscapePoster: IDLE_LANDSCAPE_POSTER,
    fallbackAction: 'idle',
    preloadNext: ['idle'],
  },
};

export const AMBIENT_IDLE_ACTIONS: readonly ReaderActionId[] = [
  'idle-tea',
  'idle-hair',
  'idle-window',
];

export type AvailabilityMap = Partial<Record<ReaderActionId, boolean>>;

export function isActionUsable(
  id: ReaderActionId,
  failedActions?: ReadonlySet<ReaderActionId>,
  availabilityOverride?: AvailabilityMap,
): boolean {
  if (failedActions?.has(id)) return false;
  if (availabilityOverride && id in availabilityOverride) {
    return Boolean(availabilityOverride[id]);
  }
  return READER_ACTIONS[id].available;
}

/**
 * Walks the fallback chain until an available, non-failed action is found.
 * Always terminates at a base pose ('idle' or 'reading').
 */
export function resolveAvailableAction(
  requested: ReaderActionId,
  failedActions?: ReadonlySet<ReaderActionId>,
  availabilityOverride?: AvailabilityMap,
): ReaderActionId {
  const visited = new Set<ReaderActionId>();
  let current: ReaderActionId = requested;
  while (!visited.has(current)) {
    visited.add(current);
    if (isActionUsable(current, failedActions, availabilityOverride)) {
      return current;
    }
    const next = READER_ACTIONS[current].fallbackAction;
    if (next === current) break;
    current = next;
  }
  return READER_ACTIONS[requested].endPoseGroup === 'reading' ? 'reading' : 'idle';
}

export interface ResolvedActionMedia {
  action: ReaderActionId;
  spec: ReaderActionSpec;
  src: string;
  poster: string;
  preloadUrls: string[];
}

/**
 * Returns media URLs strictly for the active orientation (portrait vs landscape)
 * and at most 2 targeted preload candidates.
 */
export function getActionMedia(
  requested: ReaderActionId,
  portrait: boolean,
  failedActions?: ReadonlySet<ReaderActionId>,
  availabilityOverride?: AvailabilityMap,
): ResolvedActionMedia {
  const action = resolveAvailableAction(requested, failedActions, availabilityOverride);
  const spec = READER_ACTIONS[action];
  const src = portrait ? spec.portraitSrc : spec.landscapeSrc;
  const poster = portrait ? spec.portraitPoster : spec.landscapePoster;

  const preloadUrls: string[] = [];
  for (const candidate of spec.preloadNext) {
    if (preloadUrls.length >= 2) break;
    const resolved = resolveAvailableAction(candidate, failedActions, availabilityOverride);
    if (resolved === action) continue;
    const candidateSpec = READER_ACTIONS[resolved];
    const url = portrait ? candidateSpec.portraitSrc : candidateSpec.landscapeSrc;
    if (!preloadUrls.includes(url)) {
      preloadUrls.push(url);
    }
  }

  return { action, spec, src, poster, preloadUrls };
}
