export interface Segment {
  id: string;
  start: number;
  end: number;
  text: string;
  normalized: string;
  attempt?: string;
  bestAccuracy?: number;
  dictationSkipped?: boolean;
  status: "idle" | "dictation_done" | "shadowing_done" | "completed";
}

export interface StudySession {
  sessionId: string;
  videoId: string;
  title: string;
  duration: number;
  segments: Segment[];
}

export type LearningStep = "dictation" | "shadowing" | "overspeed";

export interface PlaybackState {
  currentSegmentIndex: number;
  currentTime: number;
  playbackRate: number;
  isLooping: boolean;
  isBlurEnabled: boolean;
  syncOffset: number;
}
