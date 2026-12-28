import { describe, expect, it } from 'vitest';

import {
  READER_ACTIONS,
  getActionMedia,
  resolveAvailableAction,
  type AvailabilityMap,
  type ReaderActionId,
} from '../readerActions';
import {
  createInitialReaderState,
  reduceReaderState,
} from '../readerStateMachine';

const ALL_ACTION_IDS = Object.keys(READER_ACTIONS) as ReaderActionId[];

const LEGACY_SIX_ONLY: AvailabilityMap = {
  'idle-to-reading': false,
  'reading-to-idle': false,
  shuffle: false,
  offer: false,
  observe: false,
  comfort: false,
  smile: false,
  welcome: false,
  farewell: false,
  'idle-tea': false,
  'idle-hair': false,
};

const NEW_ELEVEN_ACTIONS: readonly ReaderActionId[] = [
  'idle-to-reading',
  'reading-to-idle',
  'shuffle',
  'offer',
  'observe',
  'comfort',
  'smile',
  'welcome',
  'farewell',
  'idle-tea',
  'idle-hair',
];

describe('readerActions manifest & fallback', () => {
  it('marks all 17 sanctuary actions available by default with v=4 on the 3 retakes and v=3 on the remaining 19 new clips', () => {
    expect(ALL_ACTION_IDS).toHaveLength(17);
    for (const id of ALL_ACTION_IDS) {
      expect(READER_ACTIONS[id].available).toBe(true);
    }
    const v4Portrait = new Set<ReaderActionId>(['reading-to-idle']);
    const v4Landscape = new Set<ReaderActionId>(['reading-to-idle', 'idle-hair']);
    for (const id of NEW_ELEVEN_ACTIONS) {
      const pVer = v4Portrait.has(id) ? 'v=4' : 'v=3';
      const lVer = v4Landscape.has(id) ? 'v=4' : 'v=3';
      expect(READER_ACTIONS[id].portraitSrc).toContain(`reader-${id}-portrait.mp4?${pVer}`);
      expect(READER_ACTIONS[id].landscapeSrc).toContain(`reader-${id}.mp4?${lVer}`);
    }
  });

  it('resolves disabled or runtime-failed actions cleanly along their fallback chains', () => {
    // Explicit fallback chain when the 11 actions are disabled via availability override
    expect(resolveAvailableAction('idle-to-reading', undefined, LEGACY_SIX_ONLY)).toBe('reading');
    expect(resolveAvailableAction('reading-to-idle', undefined, LEGACY_SIX_ONLY)).toBe('idle');
    expect(resolveAvailableAction('comfort', undefined, LEGACY_SIX_ONLY)).toBe('listening');
    expect(resolveAvailableAction('smile', undefined, LEGACY_SIX_ONLY)).toBe('nod');
    expect(resolveAvailableAction('observe', undefined, LEGACY_SIX_ONLY)).toBe('reading');
    expect(resolveAvailableAction('shuffle', undefined, LEGACY_SIX_ONLY)).toBe('thinking');
    expect(resolveAvailableAction('offer', undefined, LEGACY_SIX_ONLY)).toBe('listening');
    expect(resolveAvailableAction('welcome', undefined, LEGACY_SIX_ONLY)).toBe('idle');
    expect(resolveAvailableAction('farewell', undefined, LEGACY_SIX_ONLY)).toBe('idle');
    expect(resolveAvailableAction('idle-tea', undefined, LEGACY_SIX_ONLY)).toBe('idle');
    expect(resolveAvailableAction('idle-hair', undefined, LEGACY_SIX_ONLY)).toBe('idle');

    // Runtime failure fallback chains with default full manifest
    const failed = new Set<ReaderActionId>([
      'shuffle',
      'thinking',
      'comfort',
      'listening',
      'smile',
      'nod',
      'observe',
    ]);
    expect(resolveAvailableAction('thinking', failed)).toBe('idle');
    expect(resolveAvailableAction('shuffle', failed)).toBe('idle');
    expect(resolveAvailableAction('comfort', failed)).toBe('idle');
    expect(resolveAvailableAction('smile', failed)).toBe('idle');
    expect(resolveAvailableAction('observe', failed)).toBe('reading');
  });

  it('returns strictly portrait or landscape media URLs for all 17 actions and at most 2 preload candidates', () => {
    for (const id of ALL_ACTION_IDS) {
      const portraitMedia = getActionMedia(id, true);
      expect(portraitMedia.src).toContain('-portrait.mp4');
      expect(portraitMedia.preloadUrls.length).toBeLessThanOrEqual(2);
      for (const url of portraitMedia.preloadUrls) {
        expect(url).toContain('-portrait.mp4');
      }

      const landscapeMedia = getActionMedia(id, false);
      expect(landscapeMedia.src).not.toContain('-portrait.mp4');
      expect(landscapeMedia.preloadUrls.length).toBeLessThanOrEqual(2);
      for (const url of landscapeMedia.preloadUrls) {
        expect(url).not.toContain('-portrait.mp4');
      }
    }
  });
});

describe('readerStateMachine', () => {
  it('orchestrates full 17-action choreography by default (welcome, bridges, ritual, emotions, farewell, ambient rotation)', () => {
    let s = createInitialReaderState(0);

    // Enter -> welcome (oneshot) -> idle
    s = reduceReaderState(s, { type: 'ENTER', now: 10 });
    expect(s.currentAction).toBe('welcome');
    expect(s.queuedAction).toBe('idle');
    expect(s.hasWelcomed).toBe(true);
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('idle');
    expect(s.queuedAction).toBeNull();

    // Start typing -> listening; duplicate TYPING_START is a no-op
    s = reduceReaderState(s, { type: 'TYPING_START', now: 30 });
    expect(s.currentAction).toBe('listening');
    const revAfterListening = s.revision;
    expect(reduceReaderState(s, { type: 'TYPING_START', now: 35 })).toBe(s);
    expect(s.revision).toBe(revAfterListening);

    // Submit anxious question -> comfort (oneshot) -> thinking
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', emotion: 'comfort', now: 50 });
    expect(s.currentAction).toBe('comfort');
    expect(s.queuedAction).toBe('thinking');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('thinking');

    // Submit happy question -> smile (oneshot) -> thinking
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', emotion: 'smile', now: 70 });
    expect(s.currentAction).toBe('smile');
    expect(s.queuedAction).toBe('thinking');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('thinking');

    // Spread proposed -> idle-to-reading bridge -> reading
    s = reduceReaderState(s, { type: 'SPREAD_PROPOSED', now: 100 });
    expect(s.currentAction).toBe('idle-to-reading');
    expect(s.queuedAction).toBe('reading');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('reading');
    expect(s.poseGroup).toBe('reading');

    // Repeated READING_ACTIVE (flipping spoken lines) is a strict no-op
    const readingRev = s.revision;
    const sFlip = reduceReaderState(s, { type: 'READING_ACTIVE', now: 120 });
    expect(sFlip).toBe(s);
    expect(sFlip.revision).toBe(readingRev);

    // Follow-up from reading -> reading-to-idle bridge -> listening
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', isFollowUp: true, now: 200 });
    expect(s.currentAction).toBe('reading-to-idle');
    expect(s.queuedAction).toBe('listening');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('listening');
    expect(s.poseGroup).toBe('idle');

    // Confirm spread -> shuffle (loop)
    s = reduceReaderState(s, { type: 'SPREAD_CONFIRMED', now: 250 });
    expect(s.currentAction).toBe('shuffle');
    expect(s.queuedAction).toBeNull();

    // Enter pick phase -> offer (oneshot) -> reading
    s = reduceReaderState(s, { type: 'PICK_STAGE', now: 300 });
    expect(s.currentAction).toBe('offer');
    expect(s.queuedAction).toBe('reading');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('reading');
    expect(s.poseGroup).toBe('reading');

    // Draw/inspect card -> observe (loop)
    s = reduceReaderState(s, { type: 'DRAW_CARD', now: 350 });
    expect(s.currentAction).toBe('observe');
    expect(s.queuedAction).toBeNull();

    // Runtime failure of observe falls back cleanly to reading
    s = reduceReaderState(s, { type: 'ACTION_FAILED', action: 'observe', revision: s.revision });
    expect(s.currentAction).toBe('reading');

    // Farewell -> farewell (oneshot) -> idle
    s = reduceReaderState(s, { type: 'FAREWELL', now: 400 });
    expect(s.currentAction).toBe('farewell');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('idle');
    expect(s.poseGroup).toBe('idle');

    // Ambient idle rotates across idle-tea, idle-hair, idle-window without immediate repeats
    s = reduceReaderState(s, { type: 'AMBIENT_IDLE', random: () => 0, now: 500 });
    expect(s.currentAction).toBe('idle-tea');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });

    s = reduceReaderState(s, { type: 'AMBIENT_IDLE', random: () => 0, now: 600 });
    expect(s.currentAction).toBe('idle-hair');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });

    s = reduceReaderState(s, { type: 'AMBIENT_IDLE', random: () => 0.99, now: 700 });
    expect(s.currentAction).toBe('idle-window');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('idle');
  });

  it('preserves graceful fallback choreography when only the original 6 clips are available', () => {
    const opts = { availabilityOverride: LEGACY_SIX_ONLY };
    let s = createInitialReaderState(0);

    s = reduceReaderState(s, { type: 'ENTER', now: 100 }, opts);
    expect(s.currentAction).toBe('idle');
    expect(s.queuedAction).toBeNull();

    s = reduceReaderState(s, { type: 'SPREAD_PROPOSED', now: 200 }, opts);
    expect(s.currentAction).toBe('reading');
    expect(s.poseGroup).toBe('reading');

    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', isFollowUp: true, now: 300 }, opts);
    expect(s.currentAction).toBe('listening');
    expect(s.poseGroup).toBe('idle');

    s = reduceReaderState(s, { type: 'FAREWELL', now: 350 }, opts);
    expect(s.currentAction).toBe('idle');
    s = reduceReaderState(s, { type: 'AMBIENT_IDLE', random: () => 0, now: 400 }, opts);
    expect(s.currentAction).toBe('idle-window');
  });

  it('cancels stale ACTION_ENDED callbacks when rapid user actions preempt an in-flight oneshot', () => {
    let s = createInitialReaderState(0);
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', now: 100 });
    expect(s.currentAction).toBe('nod');
    const staleNodRevision = s.revision;

    // User immediately triggers spread proposal before nod finishes
    s = reduceReaderState(s, { type: 'SPREAD_PROPOSED', now: 120 });
    expect(s.currentAction).toBe('idle-to-reading');
    const bridgeRevision = s.revision;

    // Stale ACTION_ENDED from nod is ignored
    const afterStale = reduceReaderState(s, {
      type: 'ACTION_ENDED',
      revision: staleNodRevision,
    });
    expect(afterStale).toBe(s);
    expect(afterStale.revision).toBe(bridgeRevision);
  });
});
