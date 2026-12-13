import { useEffect, useRef } from 'react';

interface BackEntry {
  id: number;
  depth: number;
  onBack: () => void;
  closedByPop: boolean;
}

const HISTORY_DEPTH_KEY = '__epDepth';

let nextEntryId = 1;
let entries: BackEntry[] = [];
let pendingBackTimer: number | null = null;
let listenerAttached = false;

function readHistoryDepth(): number {
  if (typeof window === 'undefined') return 0;
  const state = window.history.state as Record<string, unknown> | null;
  const val = state?.[HISTORY_DEPTH_KEY];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

function handleGlobalPopState() {
  const currentDepth = readHistoryDepth();
  // Close any layers whose depth is now above the current browser history depth,
  // starting from the topmost layer downward.
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    if (entry.depth > currentDepth) {
      entry.closedByPop = true;
      entries.splice(i, 1);
      entry.onBack();
    }
  }
}

function ensurePopStateListener() {
  if (typeof window === 'undefined' || listenerAttached) return;
  window.addEventListener('popstate', handleGlobalPopState);
  listenerAttached = true;
}

function registerEntry(onBack: () => void): BackEntry {
  ensurePopStateListener();

  let depth: number;
  if (pendingBackTimer !== null) {
    // Another layer closed in the same commit; reuse its history slot cleanly
    // instead of racing an async history.back() against a synchronous pushState.
    window.clearTimeout(pendingBackTimer);
    pendingBackTimer = null;
    depth = Math.max(1, readHistoryDepth());
    const prevState = (window.history.state as Record<string, unknown> | null) ?? {};
    window.history.replaceState({ ...prevState, [HISTORY_DEPTH_KEY]: depth }, '');
  } else {
    depth = readHistoryDepth() + 1;
    const prevState = (window.history.state as Record<string, unknown> | null) ?? {};
    window.history.pushState({ ...prevState, [HISTORY_DEPTH_KEY]: depth }, '');
  }

  const entry: BackEntry = {
    id: nextEntryId++,
    depth,
    onBack,
    closedByPop: false
  };
  entries.push(entry);
  return entry;
}

function unregisterEntry(entry: BackEntry) {
  entries = entries.filter((item) => item.id !== entry.id);

  if (entry.closedByPop || typeof window === 'undefined') {
    return;
  }

  const targetDepth = entries.length > 0 ? entries[entries.length - 1].depth : 0;
  const currentDepth = readHistoryDepth();
  if (currentDepth > targetDepth) {
    if (pendingBackTimer !== null) {
      window.clearTimeout(pendingBackTimer);
    }
    pendingBackTimer = window.setTimeout(() => {
      pendingBackTimer = null;
      const latestTarget = entries.length > 0 ? entries[entries.length - 1].depth : 0;
      const latestCurrent = readHistoryDepth();
      const delta = latestTarget - latestCurrent;
      if (delta < 0) {
        window.history.go(delta);
      }
    }, 0);
  }
}

export function resetBackNavigationStateForTests(): void {
  if (pendingBackTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(pendingBackTimer);
  }
  pendingBackTimer = null;
  entries = [];
  if (typeof window !== 'undefined') {
    const prevState = (window.history.state as Record<string, unknown> | null) ?? {};
    window.history.replaceState({ ...prevState, [HISTORY_DEPTH_KEY]: 0 }, '');
  }
}

/**
 * Integrates a modal, drawer, overlay, or sub-view with the mobile hardware/swipe
 * Back button via History API state depth tracking.
 */
export function useBackNavigation(active: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;

    const entry = registerEntry(() => {
      onBackRef.current();
    });

    return () => {
      unregisterEntry(entry);
    };
  }, [active]);
}

