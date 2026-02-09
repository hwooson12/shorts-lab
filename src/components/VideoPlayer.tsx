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
    if (window.YT?.Player) {
      resolve();
      return;
    }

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
  const wrapperRef = useRef<HTMLDivElement>(null);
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

  const onPoll = useCallback(() => {
    const player = playerRef.current;
    if (!player || !isPlayerReady.current) return;

    try {
      const state = player.getPlayerState();
      if (state !== YT.PlayerState.PLAYING) return;

      const time = player.getCurrentTime();
      setCurrentTime(time);

      const {
        segment: seg,
        isLooping: loop,
        syncOffset: offset,
      } = loopStateRef.current;
      if (!seg || !loop) return;

      const loopEnd = seg.end + offset;
      if (time >= loopEnd - SEEK_TOLERANCE) {
        player.seekTo(seg.start + offset, true);
      }
    } catch {
      // Player may not be ready yet
    }
  }, [setCurrentTime]);

  // -- Effects --------------------------------------------------------------

  /** 1. Load YT API and create player instance imperatively. */
  useEffect(() => {
    if (!session?.videoId || !wrapperRef.current) return;

    let destroyed = false;

    // Create a throw-away div for YT.Player to replace with an iframe.
    // This keeps the iframe lifecycle outside React's DOM reconciliation.
    const playerDiv = document.createElement("div");
    wrapperRef.current.prepend(playerDiv);

    async function init() {
      await loadYTApi();
      if (destroyed) return;

      const w = wrapperRef.current!.clientWidth;
      const h = wrapperRef.current!.clientHeight;

      const player = new YT.Player(playerDiv, {
        width: w || 360,
        height: h || 640,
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

            player.setPlaybackRate(
              useStudyStore.getState().playback.playbackRate,
            );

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
      <div className="flex items-center justify-center rounded-2xl bg-zinc-900 h-[70vh] aspect-[9/16]">
        <p className="text-zinc-500 text-sm">No video loaded</p>
      </div>
    );
  }

  const toggleBlur = useStudyStore((s) => s.toggleBlur);

  return (
    <div
      ref={wrapperRef}
      className="relative h-[70vh] aspect-[9/16] overflow-hidden rounded-2xl bg-black"
    >
      {/* YT.Player iframe is inserted here imperatively */}

      {/* Subtitle blur — bottom 30% only */}
      {isBlurEnabled && (
        <div className="absolute inset-x-0 bottom-0 z-10 h-[30%] backdrop-blur-md bg-black/30 pointer-events-none" />
      )}

      {/* Blur toggle button */}
      <button
        type="button"
        onClick={toggleBlur}
        className="absolute right-2 top-2 z-20 flex items-center gap-1.5 rounded-lg bg-black/60 px-2.5 py-1.5 text-xs font-medium text-white/80 backdrop-blur-sm transition-colors hover:bg-black/80 hover:text-white"
      >
        {isBlurEnabled ? (
          <>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
              <path d="M3.28 2.22a.75.75 0 0 0-1.06 1.06l14.5 14.5a.75.75 0 1 0 1.06-1.06l-1.745-1.745a10.029 10.029 0 0 0 3.3-4.38 1.651 1.651 0 0 0 0-1.185A10.004 10.004 0 0 0 9.999 3a9.956 9.956 0 0 0-4.744 1.194L3.28 2.22ZM7.752 6.69l1.092 1.092a2.5 2.5 0 0 1 3.374 3.373l1.091 1.092a4 4 0 0 0-5.557-5.557Z" />
              <path d="m10.748 13.93 2.523 2.523a9.987 9.987 0 0 1-3.27.547c-4.258 0-7.894-2.66-9.337-6.41a1.651 1.651 0 0 1 0-1.186A10.007 10.007 0 0 1 4.09 5.12L6.38 7.41a4 4 0 0 0 4.368 6.52Z" />
            </svg>
            CC Hidden
          </>
        ) : (
          <>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5">
              <path d="M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
              <path fillRule="evenodd" d="M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z" clipRule="evenodd" />
            </svg>
            CC Visible
          </>
        )}
      </button>
    </div>
  );
}
