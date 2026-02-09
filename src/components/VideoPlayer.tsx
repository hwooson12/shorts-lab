"use client";

import { useEffect, useRef, useCallback } from "react";
import { useStudyStore } from "@/store/useStudyStore";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const POLL_INTERVAL_MS = 100;
const SEEK_TOLERANCE = 0.1;
const YT_IFRAME_API_URL = "https://www.youtube.com/iframe_api";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Append the YouTube IFrame API script if not already present. */
function loadYTApi(): Promise<void> {
  return new Promise((resolve) => {
    // Already loaded
    if (window.YT?.Player) {
      resolve();
      return;
    }

    // Another component already appended the script — just wait for callback
    const existing = document.querySelector(
      `script[src="${YT_IFRAME_API_URL}"]`,
    );
    if (existing) {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        prev?.();
        resolve();
      };
      return;
    }

    // First load
    const tag = document.createElement("script");
    tag.src = YT_IFRAME_API_URL;

    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };

    document.head.appendChild(tag);
  });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function VideoPlayer() {
  // -- Store selectors ------------------------------------------------------
  const session = useStudyStore((s) => s.session);
  const playback = useStudyStore((s) => s.playback);
  const setCurrentTime = useStudyStore((s) => s.setCurrentTime);
  const segment = useStudyStore((s) => s.currentSegment());

  const {
    currentSegmentIndex,
    playbackRate,
    isLooping,
    isBlurEnabled,
    syncOffset,
  } = playback;

  // -- Refs -----------------------------------------------------------------
  const containerRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YT.Player | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isPlayerReady = useRef(false);

  // Stable ref for values used inside polling callback to avoid stale closures
  const loopStateRef = useRef({
    segment: segment,
    isLooping: isLooping,
    syncOffset: syncOffset,
  });

  useEffect(() => {
    loopStateRef.current = { segment, isLooping, syncOffset };
  }, [segment, isLooping, syncOffset]);

  // -- Callbacks ------------------------------------------------------------

  /** Polling callback — checks currentTime and loops if needed. */
  const onPoll = useCallback(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReady.current) return;

    const state = player.getPlayerState();
    if (state !== YT.PlayerState.PLAYING) return;

    const time = player.getCurrentTime();
    setCurrentTime(time);

    const { segment: seg, isLooping: loop, syncOffset: offset } = loopStateRef.current;
    if (!seg || !loop) return;

    const loopEnd = seg.end + offset;
    if (time >= loopEnd - SEEK_TOLERANCE) {
      player.seekTo(seg.start + offset, true);
    }
  }, [setCurrentTime]);

  // -- Effects --------------------------------------------------------------

  /** 1. Load YT API and create player instance. */
  useEffect(() => {
    if (!session?.videoId) return;

    let destroyed = false;

    async function init() {
      await loadYTApi();
      if (destroyed || !containerRef.current) return;

      // Create the player
      const player = new YT.Player(containerRef.current, {
        width: "100%",
        height: "100%",
        videoId: session!.videoId,
        playerVars: {
          autoplay: 1,
          controls: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1,
          iv_load_policy: 3,
          cc_load_policy: 0,
        },
        events: {
          onReady: () => {
            if (destroyed) return;
            isPlayerReady.current = true;

            // Apply initial playback rate
            player.setPlaybackRate(
              useStudyStore.getState().playback.playbackRate,
            );

            // Seek to the initial segment start
            const seg = useStudyStore.getState().currentSegment();
            const offset = useStudyStore.getState().playback.syncOffset;
            if (seg) {
              player.seekTo(seg.start + offset, true);
            }
          },
        },
      });

      playerRef.current = player;
    }

    init();

    return () => {
      destroyed = true;
      isPlayerReady.current = false;
      if (playerRef.current) {
        try {
          playerRef.current.destroy();
        } catch {
          // Player may already be disposed
        }
        playerRef.current = null;
      }
    };
  }, [session?.videoId]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 2. Set up / tear down polling interval. */
  useEffect(() => {
    pollRef.current = setInterval(onPoll, POLL_INTERVAL_MS);

    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [onPoll]);

  /** 3. When currentSegmentIndex changes, seek to new segment start. */
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReady.current || !segment) return;

    player.seekTo(segment.start + syncOffset, true);
  }, [currentSegmentIndex, segment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** 4. When playbackRate changes, apply to player. */
  useEffect(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReady.current) return;

    player.setPlaybackRate(playbackRate);
  }, [playbackRate]);

  // -- Render ---------------------------------------------------------------

  if (!session?.videoId) {
    return (
      <div className="flex items-center justify-center rounded-2xl bg-neutral-900 aspect-[9/16] max-h-[70vh] w-auto">
        <p className="text-neutral-500 text-sm">No video loaded</p>
      </div>
    );
  }

  return (
    <div className="relative aspect-[9/16] max-h-[70vh] w-auto overflow-hidden rounded-2xl bg-black">
      {/* YouTube player container */}
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />

      {/* Blur overlay for dictation step */}
      {isBlurEnabled && (
        <div className="absolute inset-0 z-10 backdrop-blur-md bg-black/30 pointer-events-none" />
      )}
    </div>
  );
}
