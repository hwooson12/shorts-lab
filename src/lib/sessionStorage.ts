import type { StudySession, LearningStep } from "@/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface PersistedProgress {
  currentSegmentIndex: number;
  currentStep: LearningStep;
  playbackRate: number;
  updatedAt: string; // ISO 8601
}

export interface SessionSummary {
  sessionId: string;
  videoId: string;
  title: string;
  segmentCount: number;
  completedCount: number;
  currentStep: LearningStep;
  currentSegmentIndex: number;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Storage keys
// ---------------------------------------------------------------------------

const INDEX_KEY = "shorts_lab:index"; // string[] of sessionIds
const sessionKey = (id: string) => `shorts_lab:session:${id}`;
const progressKey = (id: string) => `shorts_lab:progress:${id}`;

// ---------------------------------------------------------------------------
// SSR guard
// ---------------------------------------------------------------------------

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  return window.localStorage;
}

// ---------------------------------------------------------------------------
// Index helpers
// ---------------------------------------------------------------------------

function readIndex(): string[] {
  const s = storage();
  if (!s) return [];
  try {
    const raw = s.getItem(INDEX_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function writeIndex(ids: string[]) {
  storage()?.setItem(INDEX_KEY, JSON.stringify(ids));
}

function addToIndex(sessionId: string) {
  const ids = readIndex().filter((id) => id !== sessionId);
  ids.unshift(sessionId); // most-recent first
  writeIndex(ids);
}

function removeFromIndex(sessionId: string) {
  writeIndex(readIndex().filter((id) => id !== sessionId));
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function saveSession(session: StudySession) {
  const s = storage();
  if (!s) return;
  s.setItem(sessionKey(session.sessionId), JSON.stringify(session));
  addToIndex(session.sessionId);
}

export function loadSession(sessionId: string): StudySession | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(sessionKey(sessionId));
    return raw ? (JSON.parse(raw) as StudySession) : null;
  } catch {
    return null;
  }
}

export function saveProgress(sessionId: string, progress: PersistedProgress) {
  storage()?.setItem(progressKey(sessionId), JSON.stringify(progress));
}

export function loadProgress(sessionId: string): PersistedProgress | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(progressKey(sessionId));
    return raw ? (JSON.parse(raw) as PersistedProgress) : null;
  } catch {
    return null;
  }
}

export function listSessions(): SessionSummary[] {
  const s = storage();
  if (!s) return [];

  const ids = readIndex();
  const summaries: SessionSummary[] = [];

  for (const id of ids) {
    try {
      const sessionRaw = s.getItem(sessionKey(id));
      if (!sessionRaw) continue;

      const session = JSON.parse(sessionRaw) as StudySession;
      const progress = loadProgress(id);

      const completedCount = session.segments.filter(
        (seg) => seg.status === "completed",
      ).length;

      summaries.push({
        sessionId: session.sessionId,
        videoId: session.videoId,
        title: session.title,
        segmentCount: session.segments.length,
        completedCount,
        currentStep: progress?.currentStep ?? "dictation",
        currentSegmentIndex: progress?.currentSegmentIndex ?? 0,
        updatedAt: progress?.updatedAt ?? new Date().toISOString(),
      });
    } catch {
      // Skip corrupted entries
    }
  }

  return summaries;
}

export function deleteSession(sessionId: string) {
  const s = storage();
  if (!s) return;
  s.removeItem(sessionKey(sessionId));
  s.removeItem(progressKey(sessionId));
  removeFromIndex(sessionId);
}
