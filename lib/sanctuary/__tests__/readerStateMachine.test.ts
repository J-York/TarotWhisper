import { describe, expect, it } from 'vitest';

import {
  READER_ACTIONS,
  getActionMedia,
  resolveAvailableAction,
  type AvailabilityMap,
} from '../readerActions';
import {
  createInitialReaderState,
  reduceReaderState,
} from '../readerStateMachine';

const ALL_ACTIONS_AVAILABLE: AvailabilityMap = {
  'idle-to-reading': true,
  'reading-to-idle': true,
  shuffle: true,
  offer: true,
  observe: true,
  comfort: true,
  smile: true,
  welcome: true,
  farewell: true,
  'idle-tea': true,
  'idle-hair': true,
  'idle-window': true,
};

describe('readerActions manifest & fallback', () => {
  it('marks only the 6 verified actions available by default and keeps all 11 pending slots cleanly disabled', () => {
    for (const id of [
      'idle',
      'reading',
      'listening',
      'thinking',
      'nod',
      'idle-window',
    ] as const) {
      expect(READER_ACTIONS[id].available).toBe(true);
    }

    for (const id of [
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
    ] as const) {
      expect(READER_ACTIONS[id].available).toBe(false);
    }
  });

  it('resolves unavailable or failed actions cleanly to valid fallbacks', () => {
    // Pending P0/P1/P2 fallbacks with default manifest
    expect(resolveAvailableAction('idle-to-reading')).toBe('reading');
    expect(resolveAvailableAction('reading-to-idle')).toBe('idle');
    expect(resolveAvailableAction('comfort')).toBe('listening');
    expect(resolveAvailableAction('smile')).toBe('nod');
    expect(resolveAvailableAction('observe')).toBe('reading');
    expect(resolveAvailableAction('shuffle')).toBe('thinking');
    expect(resolveAvailableAction('offer')).toBe('listening');
    expect(resolveAvailableAction('welcome')).toBe('idle');
    expect(resolveAvailableAction('farewell')).toBe('idle');
    expect(resolveAvailableAction('idle-tea')).toBe('idle');
    expect(resolveAvailableAction('idle-hair')).toBe('idle');

    // Runtime failure fallback chains
    const failed = new Set(['thinking', 'listening', 'nod'] as const);
    expect(resolveAvailableAction('thinking', failed)).toBe('idle');
    expect(resolveAvailableAction('shuffle', failed)).toBe('idle');
    expect(resolveAvailableAction('comfort', failed)).toBe('idle');
    expect(resolveAvailableAction('smile', failed)).toBe('idle');
  });

  it('returns strictly portrait or landscape media URLs and at most 2 preload candidates', () => {
    const portraitMedia = getActionMedia('listening', true);
    expect(portraitMedia.src).toContain('-portrait.mp4');
    expect(portraitMedia.preloadUrls.length).toBeLessThanOrEqual(2);
    for (const url of portraitMedia.preloadUrls) {
      expect(url).toContain('-portrait.mp4');
    }

    const landscapeMedia = getActionMedia('listening', false);
    expect(landscapeMedia.src).not.toContain('-portrait.mp4');
    for (const url of landscapeMedia.preloadUrls) {
      expect(url).not.toContain('-portrait.mp4');
    }
  });
});

describe('readerStateMachine', () => {
  it('handles default verified 6-action choreography cleanly without missing clips', () => {
    let s = createInitialReaderState(0);

    // First enter -> idle (welcome falls back cleanly), marks welcomed
    s = reduceReaderState(s, { type: 'ENTER', now: 100 });
    expect(s.currentAction).toBe('idle');
    expect(s.queuedAction).toBeNull();
    expect(s.hasWelcomed).toBe(true);

    // Start typing -> listening
    s = reduceReaderState(s, { type: 'TYPING_START', now: 200 });
    expect(s.currentAction).toBe('listening');
    const revAfterListening = s.revision;

    // Duplicate TYPING_START does NOT replay/restart
    const sDup = reduceReaderState(s, { type: 'TYPING_START', now: 250 });
    expect(sDup).toBe(s);
    expect(sDup.revision).toBe(revAfterListening);

    // Submit question -> nod (oneshot) queued to thinking
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', emotion: 'neutral', now: 300 });
    expect(s.currentAction).toBe('nod');
    expect(s.queuedAction).toBe('thinking');
    const nodRev = s.revision;

    // nod finishes -> advances to thinking
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: nodRev });
    expect(s.currentAction).toBe('thinking');
    expect(s.queuedAction).toBeNull();

    // Spread proposed -> direct crossfade to reading (idle-to-reading unavailable)
    s = reduceReaderState(s, { type: 'SPREAD_PROPOSED', now: 400 });
    expect(s.currentAction).toBe('reading');
    expect(s.poseGroup).toBe('reading');
    const readingRev = s.revision;

    // Repeated READING_ACTIVE (e.g. flipping spoken lines / UI re-render) is a strict NO-OP
    const sFlip = reduceReaderState(s, { type: 'READING_ACTIVE', now: 450 });
    expect(sFlip).toBe(s);
    expect(sFlip.revision).toBe(readingRev);

    // Follow-up from reading pose -> direct crossfade to listening (reading-to-idle unavailable)
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', isFollowUp: true, now: 500 });
    expect(s.currentAction).toBe('listening');
    expect(s.poseGroup).toBe('idle');

    // Return to idle and trigger ambient idle -> verified 'idle-window' -> idle
    s = reduceReaderState(s, { type: 'FAREWELL', now: 550 });
    expect(s.currentAction).toBe('idle');
    s = reduceReaderState(s, { type: 'AMBIENT_IDLE', random: () => 0, now: 600 });
    expect(s.currentAction).toBe('idle-window');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision });
    expect(s.currentAction).toBe('idle');
  });

  it('cancels stale ACTION_ENDED callbacks when rapid user actions preempt an in-flight oneshot', () => {
    let s = createInitialReaderState(0);
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', now: 100 });
    expect(s.currentAction).toBe('nod');
    const staleNodRevision = s.revision;

    // User immediately triggers spread proposal before nod finishes
    s = reduceReaderState(s, { type: 'SPREAD_PROPOSED', now: 120 });
    expect(s.currentAction).toBe('reading');
    expect(s.revision).toBeGreaterThan(staleNodRevision);

    // Stale nod onEnded fires late -> MUST be ignored!
    const afterStale = reduceReaderState(s, { type: 'ACTION_ENDED', revision: staleNodRevision });
    expect(afterStale).toBe(s);
    expect(afterStale.currentAction).toBe('reading');
  });

  it('falls back gracefully when a verified video errors at runtime', () => {
    let s = createInitialReaderState(0);
    s = reduceReaderState(s, { type: 'TYPING_START', now: 100 });
    expect(s.currentAction).toBe('listening');

    s = reduceReaderState(s, {
      type: 'ACTION_FAILED',
      action: 'listening',
      revision: s.revision,
    });
    expect(s.failedActions.has('listening')).toBe(true);
    expect(s.currentAction).toBe('idle');
  });

  it('supports the full 17-action choreography (bridges, P1 ritual/emotion, P2 ambient) via availabilityOverride', () => {
    const opts = { availabilityOverride: ALL_ACTIONS_AVAILABLE };
    let s = createInitialReaderState(0);

    // First enter -> welcome -> idle
    s = reduceReaderState(s, { type: 'ENTER', now: 10 }, opts);
    expect(s.currentAction).toBe('welcome');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);
    expect(s.currentAction).toBe('idle');

    // Comfort emotion -> comfort -> thinking
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', emotion: 'comfort', now: 100 }, opts);
    expect(s.currentAction).toBe('comfort');
    expect(s.queuedAction).toBe('thinking');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);
    expect(s.currentAction).toBe('thinking');

    // Smile emotion -> smile -> thinking
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', emotion: 'smile', now: 200 }, opts);
    expect(s.currentAction).toBe('smile');
    expect(s.queuedAction).toBe('thinking');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);
    expect(s.currentAction).toBe('thinking');

    // Spread proposed -> idle-to-reading -> reading
    s = reduceReaderState(s, { type: 'SPREAD_PROPOSED', now: 220 }, opts);
    expect(s.currentAction).toBe('idle-to-reading');
    expect(s.queuedAction).toBe('reading');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);
    expect(s.currentAction).toBe('reading');
    expect(s.poseGroup).toBe('reading');

    // Follow-up while holding cards -> reading-to-idle -> listening
    s = reduceReaderState(s, { type: 'SUBMIT_QUESTION', isFollowUp: true, now: 240 }, opts);
    expect(s.currentAction).toBe('reading-to-idle');
    expect(s.queuedAction).toBe('listening');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);
    expect(s.currentAction).toBe('listening');
    expect(s.poseGroup).toBe('idle');

    // Confirm spread -> shuffle (loop)
    s = reduceReaderState(s, { type: 'SPREAD_CONFIRMED', now: 250 }, opts);
    expect(s.currentAction).toBe('shuffle');

    // Enter pick phase -> offer (oneshot) -> reading
    s = reduceReaderState(s, { type: 'PICK_STAGE', now: 300 }, opts);
    expect(s.currentAction).toBe('offer');
    expect(s.queuedAction).toBe('reading');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);
    expect(s.currentAction).toBe('reading');

    // Draw/inspect card -> observe
    s = reduceReaderState(s, { type: 'DRAW_CARD', now: 350 }, opts);
    expect(s.currentAction).toBe('observe');

    // Runtime failure of observe falls back cleanly to reading
    s = reduceReaderState(
      s,
      { type: 'ACTION_FAILED', action: 'observe', revision: s.revision },
      opts,
    );
    expect(s.currentAction).toBe('reading');

    // Farewell -> farewell -> idle
    s = reduceReaderState(s, { type: 'FAREWELL', now: 400 }, opts);
    expect(s.currentAction).toBe('farewell');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);
    expect(s.currentAction).toBe('idle');

    // Ambient idle avoids repeating the previous ambient clip
    s = reduceReaderState(s, { type: 'AMBIENT_IDLE', random: () => 0, now: 500 }, opts);
    expect(s.currentAction).toBe('idle-tea');
    expect(s.queuedAction).toBe('idle');
    s = reduceReaderState(s, { type: 'ACTION_ENDED', revision: s.revision }, opts);

    s = reduceReaderState(s, { type: 'AMBIENT_IDLE', random: () => 0, now: 600 }, opts);
    expect(s.currentAction).toBe('idle-hair');
    expect(s.queuedAction).toBe('idle');
  });
});
