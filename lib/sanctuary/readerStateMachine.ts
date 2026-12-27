/**
 * Pure, deterministic state machine for the Sanctuary tarot reader's motion choreography.
 *
 * Key invariants:
 * - Loop actions stay running steadily; identical-state dispatches are no-ops (no replay on re-render or line flip).
 * - One-shot actions play once and auto-advance to `queuedAction` (or natural resting loop).
 * - Monotonic `revision` cancels stale `onEnded` / `onError` callbacks after rapid user preemption.
 * - Pose transitions between `idle` and `reading` use natural bridge clips (`idle-to-reading` / `reading-to-idle`)
 *   when available, falling back cleanly when unavailable or failed.
 */

import {
  AMBIENT_IDLE_ACTIONS,
  READER_ACTIONS,
  isActionUsable,
  resolveAvailableAction,
  type AvailabilityMap,
  type ReaderActionId,
  type ReaderPoseGroup,
} from './readerActions';
import type { ReaderEmotion } from './readerEmotion';

export interface ReaderMachineState {
  currentAction: ReaderActionId;
  queuedAction: ReaderActionId | null;
  poseGroup: ReaderPoseGroup;
  /** Monotonic token incremented only on genuine clip transitions or restarts */
  revision: number;
  lastUserIntentAt: number;
  hasWelcomed: boolean;
  lastAmbientAction: ReaderActionId | null;
  failedActions: ReadonlySet<ReaderActionId>;
}

export type ReaderEvent =
  | { type: 'ENTER'; now?: number }
  | { type: 'TYPING_START'; now?: number }
  | { type: 'TYPING_END'; resting?: ReaderPoseGroup; now?: number }
  | { type: 'SUBMIT_QUESTION'; emotion?: ReaderEmotion; isFollowUp?: boolean; now?: number }
  | { type: 'CLARIFY_RECEIVED'; now?: number }
  | { type: 'SPREAD_PROPOSED'; now?: number }
  | { type: 'SPREAD_CONFIRMED'; now?: number }
  | { type: 'PICK_STAGE'; now?: number }
  | { type: 'DRAW_CARD'; now?: number }
  | { type: 'WAIT_INTERPRETATION'; now?: number }
  | { type: 'READING_ACTIVE'; now?: number }
  | { type: 'INSPECT_CARD'; now?: number }
  | { type: 'FAREWELL'; now?: number }
  | { type: 'AMBIENT_IDLE'; now?: number; random?: () => number }
  | { type: 'ACTION_ENDED'; revision: number }
  | { type: 'ACTION_FAILED'; action: ReaderActionId; revision: number };

export interface MachineOptions {
  availabilityOverride?: AvailabilityMap;
}

export function createInitialReaderState(now = 0): ReaderMachineState {
  return {
    currentAction: 'idle',
    queuedAction: null,
    poseGroup: 'idle',
    revision: 0,
    lastUserIntentAt: now,
    hasWelcomed: false,
    lastAmbientAction: null,
    failedActions: new Set<ReaderActionId>(),
  };
}

function transitionTo(
  state: ReaderMachineState,
  requestedCurrent: ReaderActionId,
  requestedQueued: ReaderActionId | null,
  options?: {
    now?: number;
    markWelcomed?: boolean;
    lastAmbientAction?: ReaderActionId | null;
    availabilityOverride?: AvailabilityMap;
    forceRestart?: boolean;
  },
): ReaderMachineState {
  const { failedActions } = state;
  const avail = options?.availabilityOverride;

  const resolvedCurrent = resolveAvailableAction(requestedCurrent, failedActions, avail);
  const currentSpec = READER_ACTIONS[resolvedCurrent];

  let resolvedQueued: ReaderActionId | null = null;
  if (currentSpec.kind === 'oneshot') {
    const rawNext =
      requestedQueued ?? (currentSpec.endPoseGroup === 'reading' ? 'reading' : 'idle');
    resolvedQueued = resolveAvailableAction(rawNext, failedActions, avail);
  }

  // No-op if already playing this exact loop/sequence (prevents replay on UI re-render or line flip)
  if (
    !options?.forceRestart &&
    state.currentAction === resolvedCurrent &&
    state.queuedAction === resolvedQueued
  ) {
    if (options?.markWelcomed && !state.hasWelcomed) {
      return { ...state, hasWelcomed: true };
    }
    return state;
  }

  return {
    ...state,
    currentAction: resolvedCurrent,
    queuedAction: resolvedQueued,
    poseGroup: currentSpec.endPoseGroup,
    revision: state.revision + 1,
    lastUserIntentAt: options?.now ?? state.lastUserIntentAt,
    hasWelcomed: options?.markWelcomed ? true : state.hasWelcomed,
    lastAmbientAction:
      options?.lastAmbientAction !== undefined
        ? options.lastAmbientAction
        : state.lastAmbientAction,
  };
}

/**
 * Transitions toward a target loop/action while respecting pose-group bridges
 * (`idle-to-reading` / `reading-to-idle`) whenever available.
 */
function transitionWithPoseBridge(
  state: ReaderMachineState,
  target: ReaderActionId,
  options?: {
    now?: number;
    availabilityOverride?: AvailabilityMap;
    queuedAfterTarget?: ReaderActionId | null;
  },
): ReaderMachineState {
  const { failedActions } = state;
  const avail = options?.availabilityOverride;
  const resolvedTarget = resolveAvailableAction(target, failedActions, avail);
  const targetSpec = READER_ACTIONS[resolvedTarget];

  // Already heading to this target via the appropriate bridge — keep playing smoothly!
  if (state.queuedAction === resolvedTarget && READER_ACTIONS[state.currentAction].kind === 'oneshot') {
    return state;
  }

  // Already in this exact target loop
  if (state.currentAction === resolvedTarget && state.queuedAction === (options?.queuedAfterTarget ?? null)) {
    return state;
  }

  // Bridge idle -> reading
  if (
    state.poseGroup === 'idle' &&
    targetSpec.poseGroup === 'reading' &&
    resolvedTarget !== 'idle-to-reading' &&
    isActionUsable('idle-to-reading', failedActions, avail)
  ) {
    return transitionTo(state, 'idle-to-reading', resolvedTarget, {
      now: options?.now,
      availabilityOverride: avail,
    });
  }

  // Bridge reading -> idle
  if (
    state.poseGroup === 'reading' &&
    targetSpec.poseGroup === 'idle' &&
    resolvedTarget !== 'reading-to-idle' &&
    isActionUsable('reading-to-idle', failedActions, avail)
  ) {
    return transitionTo(state, 'reading-to-idle', resolvedTarget, {
      now: options?.now,
      availabilityOverride: avail,
    });
  }

  return transitionTo(state, resolvedTarget, options?.queuedAfterTarget ?? null, {
    now: options?.now,
    availabilityOverride: avail,
  });
}

export function reduceReaderState(
  state: ReaderMachineState,
  event: ReaderEvent,
  options?: MachineOptions,
): ReaderMachineState {
  const avail = options?.availabilityOverride;

  switch (event.type) {
    case 'ENTER': {
      if (state.hasWelcomed) return state;
      if (isActionUsable('welcome', state.failedActions, avail)) {
        return transitionTo(state, 'welcome', 'idle', {
          now: event.now,
          markWelcomed: true,
          availabilityOverride: avail,
        });
      }
      return transitionTo(state, 'idle', null, {
        now: event.now,
        markWelcomed: true,
        availabilityOverride: avail,
      });
    }

    case 'TYPING_START': {
      return transitionWithPoseBridge(state, 'listening', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'TYPING_END': {
      // Only relax out of listening; don't interrupt active thinking/reading/transitions
      if (state.currentAction !== 'listening') return state;
      const resting: ReaderActionId = event.resting === 'reading' ? 'reading' : 'idle';
      return transitionWithPoseBridge(state, resting, {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'SUBMIT_QUESTION': {
      const emotion = event.emotion ?? 'neutral';

      // Follow-up while holding cards: put card down smoothly -> listening / thinking
      if (event.isFollowUp && state.poseGroup === 'reading') {
        const afterBridge: ReaderActionId =
          emotion === 'comfort' && isActionUsable('comfort', state.failedActions, avail)
            ? 'comfort'
            : emotion === 'smile' && isActionUsable('smile', state.failedActions, avail)
              ? 'smile'
              : 'listening';
        return transitionWithPoseBridge(state, afterBridge, {
          now: event.now,
          availabilityOverride: avail,
        });
      }

      // Emotion-specific reaction when P1 clips are available
      if (emotion === 'comfort' && isActionUsable('comfort', state.failedActions, avail)) {
        return transitionTo(state, 'comfort', 'thinking', {
          now: event.now,
          availabilityOverride: avail,
        });
      }
      if (emotion === 'smile' && isActionUsable('smile', state.failedActions, avail)) {
        return transitionTo(state, 'smile', 'thinking', {
          now: event.now,
          availabilityOverride: avail,
        });
      }

      // Default P0 choreography: nod -> thinking
      if (isActionUsable('nod', state.failedActions, avail)) {
        return transitionTo(state, 'nod', 'thinking', {
          now: event.now,
          availabilityOverride: avail,
          forceRestart: true,
        });
      }
      return transitionWithPoseBridge(state, 'thinking', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'CLARIFY_RECEIVED': {
      return transitionWithPoseBridge(state, 'listening', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'SPREAD_PROPOSED': {
      return transitionWithPoseBridge(state, 'reading', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'SPREAD_CONFIRMED': {
      return transitionWithPoseBridge(state, 'shuffle', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'PICK_STAGE': {
      if (isActionUsable('offer', state.failedActions, avail)) {
        return transitionTo(state, 'offer', 'reading', {
          now: event.now,
          availabilityOverride: avail,
        });
      }
      return transitionWithPoseBridge(state, 'reading', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'DRAW_CARD': {
      return transitionWithPoseBridge(state, 'observe', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'WAIT_INTERPRETATION': {
      // Prefer observe when available; otherwise stay calm in thinking (or reading if already holding cards)
      if (isActionUsable('observe', state.failedActions, avail)) {
        return transitionWithPoseBridge(state, 'observe', {
          now: event.now,
          availabilityOverride: avail,
        });
      }
      if (state.poseGroup === 'reading') {
        return transitionTo(state, 'reading', null, {
          now: event.now,
          availabilityOverride: avail,
        });
      }
      return transitionWithPoseBridge(state, 'thinking', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'READING_ACTIVE': {
      return transitionWithPoseBridge(state, 'reading', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'INSPECT_CARD': {
      return transitionWithPoseBridge(state, 'observe', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'FAREWELL': {
      if (isActionUsable('farewell', state.failedActions, avail)) {
        return transitionTo(state, 'farewell', 'idle', {
          now: event.now,
          availabilityOverride: avail,
        });
      }
      return transitionWithPoseBridge(state, 'idle', {
        now: event.now,
        availabilityOverride: avail,
      });
    }

    case 'AMBIENT_IDLE': {
      // Only trigger ambient P2 actions when genuinely resting in idle with nothing queued
      if (state.currentAction !== 'idle' || state.queuedAction !== null) {
        return state;
      }
      const candidates = AMBIENT_IDLE_ACTIONS.filter((id) =>
        isActionUsable(id, state.failedActions, avail),
      );
      if (candidates.length === 0) return state;

      // Avoid repeating the exact previous ambient action when multiple exist
      const pool =
        candidates.length > 1 && state.lastAmbientAction
          ? candidates.filter((id) => id !== state.lastAmbientAction)
          : candidates;
      const rand = (event.random ?? Math.random)();
      const index = Math.min(pool.length - 1, Math.floor(Math.max(0, rand) * pool.length));
      const chosen = pool[index];

      return transitionTo(state, chosen, 'idle', {
        now: event.now,
        lastAmbientAction: chosen,
        availabilityOverride: avail,
      });
    }

    case 'ACTION_ENDED': {
      // Ignore stale callbacks from superseded actions
      if (event.revision !== state.revision) return state;
      const currentSpec = READER_ACTIONS[state.currentAction];
      if (currentSpec.kind !== 'oneshot') return state;

      const nextAction =
        state.queuedAction ?? (currentSpec.endPoseGroup === 'reading' ? 'reading' : 'idle');
      return transitionTo(state, nextAction, null, {
        availabilityOverride: avail,
      });
    }

    case 'ACTION_FAILED': {
      const nextFailed = new Set(state.failedActions);
      nextFailed.add(event.action);
      const nextState: ReaderMachineState = {
        ...state,
        failedActions: nextFailed,
      };
      // If the failed clip is not the active one, just record it silently
      if (event.revision !== state.revision || event.action !== state.currentAction) {
        return nextState;
      }
      const fallback = resolveAvailableAction(event.action, nextFailed, avail);
      return transitionTo(nextState, fallback, state.queuedAction, {
        availabilityOverride: avail,
      });
    }
  }
}
