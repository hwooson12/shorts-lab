import { create } from "zustand";
import type {
  StudySession,
  Segment,
  LearningStep,
  PlaybackState,
} from "@/types";
import { calculateAccuracy } from "@/lib/accuracy";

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
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

interface StudyActions {
  // Session
  setSession: (session: StudySession) => void;
  createSession: (url: string) => Promise<void>;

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

  // ---- session actions ---------------------------------------------------

  setSession: (session) => {
    set({
      session,
      loading: false,
      error: null,
      currentStep: "dictation",
      dictationInput: "",
      lastAccuracy: null,
      playback: { ...initialPlayback },
    });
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
      playback: { ...state.playback, ...defaults },
    }));
  },

  submitDictation: (input: string): number => {
    const { session, playback } = get();
    if (!session) return 0;

    const segment = session.segments[playback.currentSegmentIndex];
    if (!segment) return 0;

    const accuracy = calculateAccuracy(input, segment.normalized);

    if (accuracy >= 0.9) {
      // Pass — mark segment as dictation_done, advance to shadowing
      const updated = updateSegment(session, playback.currentSegmentIndex, {
        status: "dictation_done",
        attempt: input,
      });

      const shadowingDefaults = playbackDefaultsForStep("shadowing");
      set((state) => ({
        session: updated,
        dictationInput: input,
        lastAccuracy: accuracy,
        currentStep: "shadowing",
        playback: { ...state.playback, ...shadowingDefaults },
      }));
    } else {
      // Fail — store attempt and accuracy, stay on dictation
      set({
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
        playback: {
          ...state.playback,
          ...dictationDefaults,
          currentSegmentIndex: nextIndex,
        },
      }));
    }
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
      playback: {
        ...state.playback,
        ...dictationDefaults,
        currentSegmentIndex: nextIndex,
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
