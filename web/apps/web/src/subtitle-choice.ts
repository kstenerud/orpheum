// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { TFunction } from "i18next";
import {
  drawSubtitles,
  type CaptionSource,
  type SubtitleLayer,
  type SubtitleStyle,
} from "@orpheum/player";
import {
  reportFailure,
  startingSubtitleKey,
  subtitleTrackKey,
  subtitleTrackLabel,
  textWhenReady,
  type components,
} from "@orpheum/sdk";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useSubtitlesShownToARemote } from "./picture-panel.ts";
import { useIsGuest } from "./guest-page.ts";
import { useFileSubtitleKeeping } from "./file-subtitle-keeping.ts";
import { problemText } from "./problem.ts";
import { useServices } from "./services.ts";
import type { TrackKey } from "./file-subtitle-keeping.ts";
import { subtitleStyleInEffect } from "./subtitle-style-default.ts";

// A playing video's subtitles (subtitles.tsx draws their controls): the track and style chosen and
// kept, the offset, and the chosen track drawn over the video.

/** One text subtitle track a playback offers (D217 §6). */
export type SubtitleTrack = components["schemas"]["SubtitleTrackBody"];

/** A person's choices for one file, as the server sends them. */
export type FilePreferences = components["schemas"]["PlaybackPreferencesBody"];

/** What a playing video's subtitles are chosen from, and what they are drawn over. */
interface SubtitleChoiceWays {
  readonly fileId: number;
  readonly tracks: readonly SubtitleTrack[];
  readonly preferences: FilePreferences;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
}

/** A playing video's subtitles: the tracks, the one chosen, the offset, and the ways to change them. */
export interface SubtitleChoice {
  readonly tracks: readonly SubtitleTrack[];
  readonly chosenTrackKey: TrackKey | undefined;
  readonly choose: (key: TrackKey | undefined) => void;
  /**
   * How the chosen track is drawn (D616): the style in effect, the film's or series', else the
   * device's default, else Simple on a television and Automatic elsewhere (D658 §4).
   */
  readonly style: SubtitleStyle;
  /** Draws the chosen track in style, and keeps it for the file's film or series (D658 §1). */
  readonly chooseStyle: (style: SubtitleStyle) => void;
  readonly offsetMs: number;
  /** Moves the subtitles by stepMs, later for a positive step. */
  readonly shiftOffset: (stepMs: number) => void;
  /** What failed, in the viewer's words; undefined while nothing has. */
  readonly failure: string | undefined;
  /**
   * The overlay's rows cover this share of the video's height from its bottom, 0 while they hide:
   * the page's caption of a plain track stands above them (D612). Undefined where no track is
   * shown over a video.
   */
  readonly onCoveredBelow?: ((share: number) => void) | undefined;
}

/**
 * The choice of a playing video's subtitles, the chosen track shown over it (D611) whether or not
 * a menu is drawn. It starts with the person's choices for this file, and keeps each change to them.
 */
export function useSubtitleChoice(props: SubtitleChoiceWays): SubtitleChoice {
  const { t } = useTranslation();
  const keeping = useFileSubtitleKeeping(props.fileId);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const { chosenTrackKey, choose, style, chooseStyle } = useTrackAndStyle(props, setFailure);
  const [offsetMs, setOffsetMs] = useState(props.preferences.subtitleOffsetMs);
  // The offset a newly chosen track starts with, read when its text arrives rather than in render.
  const offsetRef = useRef(props.preferences.subtitleOffsetMs);
  // A guest keeps no choice, a person's preferences refused it (D469 §4, D471): it shows one.
  const isGuest = useIsGuest();
  const track = props.tracks.find((candidate) => subtitleTrackKey(candidate) === chosenTrackKey);
  const labelOf = useTrackLabel();
  const drawn = track === undefined ? undefined : drawnTrackOf(track, labelOf(track));
  const { fileId } = props;
  const onFailed = useCallback(
    (cause: unknown): void => {
      reportSubtitleFailure(cause, fileId, chosenTrackKey);
      setFailure(problemText(t, cause));
    },
    [fileId, chosenTrackKey, t],
  );
  const { layerRef, onCoveredBelow } = useSubtitleLayer(drawn, props.videoRef, {
    offsetRef,
    onFailed,
    style,
  });
  const shiftOffset = (stepMs: number): void => {
    const newOffsetMs = offsetMs + stepMs;
    setOffsetMs(newOffsetMs);
    offsetRef.current = newOffsetMs;
    layerRef.current?.setOffsetMs(newOffsetMs);
    if (isGuest) {
      return;
    }
    keeping.keepOffset(newOffsetMs).catch((cause: unknown) => {
      setFailure(problemText(t, cause));
    });
  };
  return {
    tracks: props.tracks,
    chosenTrackKey,
    choose,
    style,
    chooseStyle,
    offsetMs,
    shiftOffset,
    failure,
    onCoveredBelow,
  };
}

/**
 * The chosen track and the style in effect (D658 §4), each change kept, except a guest's: the track
 * for the file, the style for its film or series; a failure to keep one is told through setFailure,
 * which a new choice clears.
 */
function useTrackAndStyle(
  props: SubtitleChoiceWays,
  setFailure: (failure: string | undefined) => void,
): Pick<SubtitleChoice, "chosenTrackKey" | "choose" | "style" | "chooseStyle"> {
  const { t } = useTranslation();
  const keeping = useFileSubtitleKeeping(props.fileId);
  const isGuest = useIsGuest();
  const [chosenTrackKey, setChosenTrackKey] = useState(() =>
    startingSubtitleKey(props.preferences, props.tracks),
  );
  const [style, setStyle] = useState<SubtitleStyle>(() =>
    subtitleStyleInEffect(props.preferences.subtitleStyle),
  );
  const keep = (kept: Promise<void> | undefined): void => {
    setFailure(undefined);
    kept?.catch((cause: unknown) => {
      setFailure(problemText(t, cause));
    });
  };
  return {
    chosenTrackKey,
    choose: (key) => {
      setChosenTrackKey(key);
      keep(isGuest ? undefined : keeping.keepChoice(key));
    },
    style,
    chooseStyle: (newStyle) => {
      setStyle(newStyle);
      keep(isGuest ? undefined : keeping.keepStyle(newStyle));
    },
  };
}

/**
 * Has a cast's remote show the subtitle tracks, each named as the menu names it, the one showing and
 * their timing, and choose among them and move the timing, a choice there made as one here is
 * (picture-panel.ts, D440 §5): the timing by the stepper's own shiftOffset.
 */
export function useSubtitlesWorkedByARemote(choice: SubtitleChoice): void {
  const { t, i18n } = useTranslation();
  const { tracks, chosenTrackKey, choose, offsetMs, shiftOffset } = choice;
  const options = useMemo(() => {
    const labelOf = labellerOf(t, i18n.language);
    return tracks.flatMap((track) => {
      const key = subtitleTrackKey(track);
      return key === undefined ? [] : [{ key, label: labelOf(track) }];
    });
  }, [tracks, t, i18n.language]);
  useSubtitlesShownToARemote(
    { key: chosenTrackKey, options, offsetMs },
    {
      choose,
      setOffset: (ms) => {
        shiftOffset(ms - offsetMs);
      },
    },
  );
}

/** What draws a track: its ASS, and its WebVTT named as the menu names it, for fullscreen (D254). */
function drawnTrackOf(track: SubtitleTrack, label: string): DrawnTrack {
  return { assUrl: track.assUrl, vttUrl: track.vttUrl, language: track.language, label };
}

/**
 * Tells the core's log a subtitle track failed to load or draw: the file, the track's key, and, for
 * a refusal, its code and request (reportFailure's). A "subtitles didn't show" said nothing of which
 * (the logging drill, 2026-12-01). It names no player's code, so the file is not listed as failing.
 */
export function reportSubtitleFailure(
  cause: unknown,
  fileId: number,
  key: TrackKey | undefined,
): void {
  reportFailure(cause, "Orpheum: a subtitle could not be shown", {
    fileId,
    whatFailed: `subtitle track ${key ?? "none"}`,
  });
}

/** A track as useSubtitleLayer draws it. */
type DrawnTrack = CaptionSource & { readonly assUrl: string };

/** A track's name in the menu, in the viewer's language. */
export function useTrackLabel(): (track: SubtitleTrack) => string {
  const { t, i18n } = useTranslation();
  return labellerOf(t, i18n.language);
}

/** Names a track as the menu does, in language, by t's words. */
function labellerOf(t: TFunction, language: string): (track: SubtitleTrack) => string {
  const words = {
    unknownLanguage: t("play.subtitles.unknownLanguage"),
    forced: t("play.subtitles.forced"),
    hearingImpaired: t("play.subtitles.hearingImpaired"),
    fetched: t("play.subtitles.fetched"),
  };
  return (track) => subtitleTrackLabel(track, language, words);
}

/**
 * Draws the track at its assUrl over the video once its text is extracted, with the same track as
 * captions for the browser's own fullscreen (D254), and removes both when another is chosen or the
 * page closes. It starts with the offset current when it is drawn, and with the share of the video
 * the overlay covers (D612); later changes go through the returned layer, and the share through
 * onCoveredBelow, which a track shown later starts with.
 */
function useSubtitleLayer(
  drawn: DrawnTrack | undefined,
  videoRef: RefObject<HTMLVideoElement | null>,
  options: {
    offsetRef: RefObject<number>;
    onFailed: (cause: unknown) => void;
    style: SubtitleStyle;
  },
): {
  readonly layerRef: RefObject<SubtitleLayer | undefined>;
  readonly onCoveredBelow: (share: number) => void;
} {
  const { fetchMedia } = useServices();
  const layerRef = useRef<SubtitleLayer | undefined>(undefined);
  const coveredRef = useRef(0);
  const onCoveredBelow = useCallback((share: number): void => {
    coveredRef.current = share;
    layerRef.current?.setCoveredShare(share);
  }, []);
  const { offsetRef, onFailed, style } = options;
  // Named by its parts, so a render that names the same track again keeps its layer.
  const { assUrl, vttUrl, language, label } = drawn ?? {};
  useEffect(() => {
    const video = videoRef.current;
    if (assUrl === undefined || vttUrl === undefined || video === null) {
      return undefined;
    }
    const captions = { vttUrl, language: language ?? "", label: label ?? "" };
    const aborter = new AbortController();
    textWhenReady(assUrl, { fetch: fetchMedia, signal: aborter.signal }).then(
      (ass) => {
        if (!aborter.signal.aborted) {
          try {
            layerRef.current = drawSubtitles(
              video,
              { assText: ass, captions, captionClass: "film-player__caption", style },
              offsetRef.current,
            );
            layerRef.current.setCoveredShare(coveredRef.current);
          } catch (cause: unknown) {
            onFailed(cause);
          }
        }
      },
      (cause: unknown) => {
        if (!aborter.signal.aborted) {
          onFailed(cause);
        }
      },
    );
    return () => {
      aborter.abort();
      layerRef.current?.destroy();
      layerRef.current = undefined;
    };
  }, [assUrl, vttUrl, language, label, style, videoRef, offsetRef, onFailed, fetchMedia]);
  return { layerRef, onCoveredBelow };
}
