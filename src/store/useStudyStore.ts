import { create } from "zustand";
import type {
  StudySession,
  Segment,
  LearningStep,
  PlaybackState,
} from "@/types";
import { calculateAccuracy } from "@/lib/accuracy";
import {
  saveSession as persistSession,
  loadSession,
  saveProgress,
  loadProgress,
} from "@/lib/sessionStorage";

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------

interface StudyState {
  // Session
  session: StudySession | null;
  loading: boolean;
  error: string | null;

  // Playback
  playback: PlaybackState;

  // Learning step (per-segment, resets on segment change)
  currentStep: LearningStep;

  // Dictation
  dictationInput: string;
  lastAccuracy: number | null;
  answerRevealed: boolean;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

interface StudyActions {
  // Session
  setSession: (session: StudySession) => void;
  createSession: (url: string) => Promise<void>;
  loadSessionFromStorage: (sessionId: string) => boolean;

  // Playback
  setCurrentSegmentIndex: (index: number) => void;
  setCurrentTime: (time: number) => void;
  setPlaybackRate: (rate: number) => void;
  setBlurEnabled: (enabled: boolean) => void;
  setLooping: (looping: boolean) => void;

  // Learning flow
  setCurrentStep: (step: LearningStep) => void;
  submitDictation: (input: string) => number;
  completeShadowing: () => void;
  completeOverspeed: () => void;
  nextSegment: () => void;
  goToSegment: (index: number) => void;

  // UX flexibility
  revealAnswer: () => void;
  skipDictation: () => void;
  toggleBlur: () => void;

  // Derived / helpers
  currentSegment: () => Segment | null;
  isSessionComplete: () => boolean;
}

// ---------------------------------------------------------------------------
// Defaults
// ---------------------------------------------------------------------------

const initialPlayback: PlaybackState = {
  currentSegmentIndex: 0,
  currentTime: 0,
  playbackRate: 1.0,
  isLooping: true,
  isBlurEnabled: true,
  syncOffset: 0,
};

// ---------------------------------------------------------------------------
// Helpers — apply playback defaults for each learning step
// ---------------------------------------------------------------------------

function playbackDefaultsForStep(step: LearningStep): Partial<PlaybackState> {
  switch (step) {
    case "dictation":
      return { isLooping: true, isBlurEnabled: true, playbackRate: 1.0 };
    case "shadowing":
      return { isLooping: true, isBlurEnabled: false, playbackRate: 1.0 };
    case "overspeed":
      return { isLooping: false, isBlurEnabled: false };
  }
}

// ---------------------------------------------------------------------------
// Helper — immutably update a single segment inside the session
// ---------------------------------------------------------------------------

function updateSegment(
  session: StudySession,
  index: number,
  patch: Partial<Segment>,
): StudySession {
  const segments = session.segments.map((seg, i) =>
    i === index ? { ...seg, ...patch } : seg,
  );
  return { ...session, segments };
}

// ---------------------------------------------------------------------------
// Helper — persist current progress to localStorage
// ---------------------------------------------------------------------------

function persistProgress(state: StudyState) {
  if (!state.session) return;
  saveProgress(state.session.sessionId, {
    currentSegmentIndex: state.playback.currentSegmentIndex,
    currentStep: state.currentStep,
    playbackRate: state.playback.playbackRate,
    updatedAt: new Date().toISOString(),
  });
  // Also persist the session itself (segment statuses may have changed)
  persistSession(state.session);
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useStudyStore = create<StudyState & StudyActions>()((set, get) => ({
  // ---- initial state -----------------------------------------------------
  session: null,
  loading: false,
  error: null,

  playback: { ...initialPlayback },

  currentStep: "dictation",

  dictationInput: "",
  lastAccuracy: null,
  answerRevealed: false,

  // ---- session actions ---------------------------------------------------

  setSession: (session) => {
    set({
      session,
      loading: false,
      error: null,
      currentStep: "dictation",
      dictationInput: "",
      lastAccuracy: null,
      answerRevealed: false,
      playback: { ...initialPlayback },
    });
    persistSession(session);
    saveProgress(session.sessionId, {
      currentSegmentIndex: 0,
      currentStep: "dictation",
      playbackRate: 1.0,
      updatedAt: new Date().toISOString(),
    });
  },

  loadSessionFromStorage: (sessionId: string): boolean => {
    const session = loadSession(sessionId);
    if (!session) return false;

    const progress = loadProgress(sessionId);

    const step = progress?.currentStep ?? "dictation";
    const segIndex = progress?.currentSegmentIndex ?? 0;
    const rate = progress?.playbackRate ?? 1.0;
    const defaults = playbackDefaultsForStep(step);

    set({
      session,
      loading: false,
      error: null,
      currentStep: step,
      dictationInput: "",
      lastAccuracy: null,
      answerRevealed: false,
      playback: {
        ...initialPlayback,
        ...defaults,
        currentSegmentIndex: segIndex,
        playbackRate: rate,
      },
    });

    return true;
  },

  createSession: async (url: string) => {
    set({ loading: true, error: null });
    try {
      const res = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(
          (body as { error?: string }).error ??
            `Failed to create session (${res.status})`,
        );
      }

      const session: StudySession = await res.json();
      get().setSession(session);
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  },

  // ---- playback actions --------------------------------------------------

  setCurrentSegmentIndex: (index) => {
    set((state) => ({
      playback: { ...state.playback, currentSegmentIndex: index },
    }));
  },

  setCurrentTime: (time) => {
    set((state) => ({
      playback: { ...state.playback, currentTime: time },
    }));
  },

  setPlaybackRate: (rate) => {
    set((state) => ({
      playback: { ...state.playback, playbackRate: rate },
    }));
  },

  setBlurEnabled: (enabled) => {
    set((state) => ({
      playback: { ...state.playback, isBlurEnabled: enabled },
    }));
  },

  setLooping: (looping) => {
    set((state) => ({
      playback: { ...state.playback, isLooping: looping },
    }));
  },

  // ---- learning flow actions ---------------------------------------------

  setCurrentStep: (step) => {
    const defaults = playbackDefaultsForStep(step);
    set((state) => ({
      currentStep: step,
      dictationInput: "",
      lastAccuracy: null,
      answerRevealed: false,
      playback: { ...state.playback, ...defaults },
    }));
  },

  submitDictation: (input: string): number => {
    const { session, playback } = get();
    if (!session) return 0;

    const segment = session.segments[playback.currentSegmentIndex];
    if (!segment) return 0;

    const accuracy = calculateAccuracy(input, segment.normalized);

    // Track best accuracy
    const best = Math.max(accuracy, segment.bestAccuracy ?? 0);

    if (accuracy >= 0.9) {
      // Pass — mark segment as dictation_done, advance to shadowing
      const updated = updateSegment(session, playback.currentSegmentIndex, {
        status: "dictation_done",
        attempt: input,
        bestAccuracy: best,
      });

      const shadowingDefaults = playbackDefaultsForStep("shadowing");
      set((state) => ({
        session: updated,
        dictationInput: input,
        lastAccuracy: accuracy,
        answerRevealed: false,
        currentStep: "shadowing",
        playback: { ...state.playback, ...shadowingDefaults },
      }));

      persistProgress({ ...get() });
    } else {
      // Fail — store attempt and accuracy, stay on dictation
      const updated = updateSegment(session, playback.currentSegmentIndex, {
        bestAccuracy: best,
      });
      set({
        session: updated,
        dictationInput: input,
        lastAccuracy: accuracy,
      });
    }

    return accuracy;
  },

  completeShadowing: () => {
    const { session, playback } = get();
    if (!session) return;

    const updated = updateSegment(session, playback.currentSegmentIndex, {
      status: "shadowing_done",
    });

    const overspeedDefaults = playbackDefaultsForStep("overspeed");
    set((state) => ({
      session: updated,
      currentStep: "overspeed",
      playback: { ...state.playback, ...overspeedDefaults },
    }));

    persistProgress({ ...get() });
  },

  completeOverspeed: () => {
    const { session, playback } = get();
    if (!session) return;

    const updated = updateSegment(session, playback.currentSegmentIndex, {
      status: "completed",
    });

    const isLast =
      playback.currentSegmentIndex >= session.segments.length - 1;

    if (isLast) {
      // All segments done — stay on the last segment
      set({ session: updated });
    } else {
      // Advance to next segment
      const nextIndex = playback.currentSegmentIndex + 1;
      const dictationDefaults = playbackDefaultsForStep("dictation");
      set((state) => ({
        session: updated,
        currentStep: "dictation",
        dictationInput: "",
        lastAccuracy: null,
        answerRevealed: false,
        playback: {
          ...state.playback,
          ...dictationDefaults,
          currentSegmentIndex: nextIndex,
        },
      }));
    }

    persistProgress({ ...get() });
  },

  nextSegment: () => {
    const { session, playback } = get();
    if (!session) return;

    const nextIndex = playback.currentSegmentIndex + 1;
    if (nextIndex >= session.segments.length) return;

    const dictationDefaults = playbackDefaultsForStep("dictation");
    set((state) => ({
      currentStep: "dictation",
      dictationInput: "",
      lastAccuracy: null,
      answerRevealed: false,
      playback: {
        ...state.playback,
        ...dictationDefaults,
        currentSegmentIndex: nextIndex,
      },
    }));

    persistProgress({ ...get() });
  },

  goToSegment: (index: number) => {
    const { session } = get();
    if (!session || index < 0 || index >= session.segments.length) return;

    const seg = session.segments[index];

    // Pick the right step based on segment status
    let step: LearningStep;
    switch (seg.status) {
      case "idle":
        step = "dictation";
        break;
      case "dictation_done":
        step = "shadowing";
        break;
      case "shadowing_done":
        step = "overspeed";
        break;
      case "completed":
        // Allow re-practice from dictation
        step = "dictation";
        break;
    }

    const defaults = playbackDefaultsForStep(step);
    set((state) => ({
      currentStep: step,
      dictationInput: "",
      lastAccuracy: null,
      answerRevealed: false,
      playback: {
        ...state.playback,
        ...defaults,
        currentSegmentIndex: index,
      },
    }));

    persistProgress({ ...get() });
  },

  // ---- UX flexibility actions --------------------------------------------

  revealAnswer: () => {
    set({ answerRevealed: true });
  },

  skipDictation: () => {
    const { session, playback } = get();
    if (!session) return;

    const updated = updateSegment(session, playback.currentSegmentIndex, {
      status: "dictation_done",
      dictationSkipped: true,
    });

    const shadowingDefaults = playbackDefaultsForStep("shadowing");
    set((state) => ({
      session: updated,
      currentStep: "shadowing",
      dictationInput: "",
      lastAccuracy: null,
      answerRevealed: false,
      playback: { ...state.playback, ...shadowingDefaults },
    }));

    persistProgress({ ...get() });
  },

  toggleBlur: () => {
    set((state) => ({
      playback: {
        ...state.playback,
        isBlurEnabled: !state.playback.isBlurEnabled,
      },
    }));
  },

  // ---- derived / helpers -------------------------------------------------

  currentSegment: () => {
    const { session, playback } = get();
    if (!session) return null;
    return session.segments[playback.currentSegmentIndex] ?? null;
  },

  isSessionComplete: () => {
    const { session } = get();
    if (!session) return false;
    return session.segments.every((seg) => seg.status === "completed");
  },
}));
