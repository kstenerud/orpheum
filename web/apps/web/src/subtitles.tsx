// SPDX-License-Identifier: MPL-2.0

import "./subtitles.css";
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
  subtitleTrackKey,
  subtitleTrackLabel,
  textWhenReady,
  type Api,
  type components,
} from "@orpheum/sdk";
import { useCallback, useEffect, useMemo, useRef, useState, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { Stepper } from "./stepper.tsx";
import { signedTenthsText, tenthsText } from "./number-text.ts";
import { useSubtitlesShownToARemote } from "./picture-panel.ts";
import { useIsGuest } from "./guest-page.ts";
import { problemText, throwIfRefused } from "./problem.ts";
import { ActionChooser, currentLabelOf, type ActionChoice } from "./route-chooser.tsx";
import { useServices } from "./services.tsx";
import { StatusNote } from "./status-note.tsx";

/** One text subtitle track a playback offers (D217 §6). */
export type SubtitleTrack = components["schemas"]["SubtitleTrackBody"];

/** How far one press of the offset buttons moves the subtitles, in milliseconds. */
export const offsetStepMs = 100;

/** Names a track across both kinds: a stream of the file's ("s12"), or one fetched for it ("f3"). */
export type TrackKey = string;

/** An offset as the viewer reads it: signed seconds, to the tenth, in their language. */
export function formatOffsetSeconds(offsetMs: number, viewerLanguage: string): string {
  return signedTenthsText(offsetMs / 1000, viewerLanguage);
}

/** Keeps a file's subtitle offset for the person, so the next playback starts with it. */
export async function keepOffset(
  api: Api,
  fileId: number,
  subtitleOffsetMs: number,
): Promise<void> {
  throwIfRefused(
    await api.PUT("/files/{id}/preferences", {
      params: { path: { id: fileId } },
      body: { subtitleOffsetMs },
    }),
  );
}

/** A person's choices for one file, as the server sends them. */
export type FilePreferences = components["schemas"]["PlaybackPreferencesBody"];

/** A track chosen and the style it is drawn in (D616). */
export interface StyledTrack {
  readonly key: TrackKey;
  readonly style: SubtitleStyle;
}

/**
 * Keeps a subtitle choice in a file: a track, Automatic, or one drawn in a style, or off when
 * chosen is undefined. The file plays with it again, and its language, or off, is the person's last
 * choice in the file's work, which the work's unwatched files start with (D230), in the same style
 * (D616 §2).
 */
export async function keepSubtitleChoice(
  api: Api,
  fileId: number,
  chosen: TrackKey | StyledTrack | undefined,
): Promise<void> {
  const { key, style } =
    typeof chosen === "object" ? chosen : { key: chosen, style: "automatic" as const };
  const id = key === undefined ? 0 : Number(key.slice(1));
  // Automatic is a choice naming no style, as one made before there were styles.
  const styled = style === "automatic" ? {} : { style };
  let subtitle:
    | { isOff: true }
    | { streamId: number; style?: SubtitleStyle }
    | { fetchedSubtitleId: number; style?: SubtitleStyle } = {
    isOff: true,
  };
  if (key?.startsWith("s") === true) {
    subtitle = { streamId: id, ...styled };
  } else if (key?.startsWith("f") === true) {
    subtitle = { fetchedSubtitleId: id, ...styled };
  }
  throwIfRefused(
    await api.PUT("/files/{id}/preferences", {
      params: { path: { id: fileId } },
      body: { subtitleChoice: subtitle },
    }),
  );
}

/** The track a playback starts with: the server's when it names one of the file's tracks, else none. */
export function startingTrackKey(
  preferences: FilePreferences,
  tracks: readonly SubtitleTrack[],
): TrackKey | undefined {
  const chosen =
    preferences.subtitleChoice === undefined
      ? undefined
      : subtitleTrackKey(preferences.subtitleChoice);
  return tracks.some((track) => subtitleTrackKey(track) === chosen) ? chosen : undefined;
}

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
  /** How the chosen track is drawn (D616); Automatic unless the person chose otherwise. */
  readonly style: SubtitleStyle;
  /** Draws the chosen track in style, and keeps it with the choice (D616 §2). */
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
 * The subtitle menu and offset for a playing video: the chosen track is shown over it (D611).
 * It starts with the person's choices for this file, and keeps each change to them.
 */
export function Subtitles(props: SubtitleChoiceWays): JSX.Element | null {
  return <SubtitleControls choice={useSubtitleChoice(props)} />;
}

/**
 * The choice of a playing video's subtitles, the chosen track shown over it (D611) whether or not
 * a menu is drawn. It starts with the person's choices for this file, and keeps each change to them.
 */
export function useSubtitleChoice(props: SubtitleChoiceWays): SubtitleChoice {
  const { t } = useTranslation();
  const { api } = useServices();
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
    keepOffset(api, props.fileId, newOffsetMs).catch((cause: unknown) => {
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
 * The chosen track and its style (D616), each change kept with the subtitle choice, except a guest's;
 * a failure to keep one is told through setFailure, which a new choice clears.
 */
function useTrackAndStyle(
  props: SubtitleChoiceWays,
  setFailure: (failure: string | undefined) => void,
): Pick<SubtitleChoice, "chosenTrackKey" | "choose" | "style" | "chooseStyle"> {
  const { t } = useTranslation();
  const { api } = useServices();
  const isGuest = useIsGuest();
  const [chosenTrackKey, setChosenTrackKey] = useState(() =>
    startingTrackKey(props.preferences, props.tracks),
  );
  const [style, setStyle] = useState<SubtitleStyle>(
    () => props.preferences.subtitleChoice?.style ?? "automatic",
  );
  const keep = (chosen: TrackKey | StyledTrack | undefined): void => {
    setFailure(undefined);
    if (isGuest) {
      return;
    }
    keepSubtitleChoice(api, props.fileId, chosen).catch((cause: unknown) => {
      setFailure(problemText(t, cause));
    });
  };
  return {
    chosenTrackKey,
    choose: (key) => {
      setChosenTrackKey(key);
      keep(key === undefined ? undefined : { key, style });
    },
    style,
    chooseStyle: (newStyle) => {
      setStyle(newStyle);
      // Off keeps no style, and offers none to choose.
      if (chosenTrackKey !== undefined) {
        keep({ key: chosenTrackKey, style: newStyle });
      }
    },
  };
}

/** The subtitle menu and offset, held by whoever holds the choice, shown when there are tracks. */
export function SubtitleControls(props: { readonly choice: SubtitleChoice }): JSX.Element | null {
  const { t } = useTranslation();
  const { tracks, offsetMs, shiftOffset, failure } = props.choice;
  useSubtitlesWorkedByARemote(props.choice);
  if (tracks.length === 0) {
    return null;
  }
  return (
    <div className="subtitles">
      <TrackMenu choice={props.choice} />
      <StyleMenu choice={props.choice} />
      <OffsetControl offsetMs={offsetMs} onMove={shiftOffset} />
      {failure === undefined ? null : (
        <StatusNote
          told={{ kind: "problem", text: t("play.subtitles.failed", { reason: failure }) }}
        />
      )}
    </div>
  );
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
 * The choices of the subtitles: Off first, then each track by its name, the chosen one current. Under
 * the film (TrackMenu) and over it, 💬 (player-menus.tsx), alike.
 */
export function useSubtitleChoices(choice: SubtitleChoice): readonly ActionChoice[] {
  const { t } = useTranslation();
  const labelOf = useTrackLabel();
  const { tracks, chosenTrackKey, choose } = choice;
  const off: ActionChoice = {
    key: "off",
    label: t("play.subtitles.off"),
    isCurrent: chosenTrackKey === undefined,
    onChoose: () => {
      choose(undefined);
    },
  };
  const trackChoices = tracks.map((track): ActionChoice => {
    const key = subtitleTrackKey(track);
    const label = labelOf(track);
    return {
      key: key ?? label,
      label,
      isCurrent: key !== undefined && key === chosenTrackKey,
      onChoose: () => {
        choose(key);
      },
    };
  });
  return [off, ...trackChoices];
}

/**
 * The styles a chosen text track can be drawn in (D616 §1), Automatic first, the current one marked:
 * under the film (StyleMenu) and in 💬 (player-menus.tsx) alike, and none while subtitles are off.
 */
export function useSubtitleStyleChoices(choice: SubtitleChoice): readonly ActionChoice[] {
  const { t } = useTranslation();
  const { chosenTrackKey, style, chooseStyle } = choice;
  if (chosenTrackKey === undefined) {
    return [];
  }
  const labels = {
    automatic: t("play.subtitles.styleAutomatic"),
    simple: t("play.subtitles.styleSimple"),
    full: t("play.subtitles.styleFull"),
  } as const;
  return (["automatic", "simple", "full"] as const).map((each) => ({
    key: each,
    label: labels[each],
    isCurrent: each === style,
    onChoose: () => {
      chooseStyle(each);
    },
  }));
}

/** The chosen track's style under the film (D616 §1), beside its track; none while subtitles are off. */
function StyleMenu(props: { readonly choice: SubtitleChoice }): JSX.Element | null {
  const { t } = useTranslation();
  const options = useSubtitleStyleChoices(props.choice);
  if (options.length === 0) {
    return null;
  }
  return (
    <ActionChooser
      fieldLabel={t("play.subtitles.style")}
      current={currentLabelOf(options)}
      options={options}
    />
  );
}

/**
 * The menu of tracks under the film, with "Off" first: the app's chooser (route-chooser.tsx), which a
 * remote works, where a native select was, which a television's browser does not (the 2026-10-27
 * widget audit; plans/toolkit.md step 6).
 */
function TrackMenu(props: { readonly choice: SubtitleChoice }): JSX.Element {
  const { t } = useTranslation();
  const options = useSubtitleChoices(props.choice);
  return (
    <ActionChooser
      fieldLabel={t("play.subtitles.label")}
      current={currentLabelOf(options)}
      options={options}
    />
  );
}

/** The furthest the subtitles move either way, in ms, as the server keeps a file's offset: the hub's, by
 * internal/core/together/testdata/offset-bounds.json (subtitle-offset-bound.test.ts). */
export const longestSubtitleOffsetMs = 600_000;

/** The subtitles' timing shown in seconds to a tenth, as it is stepped. */
const inSeconds = { scale: 1000, fractionDigits: 1 } as const;

/**
 * The subtitles' timing, a stepper (stepper.tsx; D538 §9), under the film and in ⁝ alike: − earlier
 * and + later by a tenth of a second, or typed in seconds, "+0.5" above zero, its caption saying
 * which way they show. A row of the stepper, not three buttons, so a remote's Left and Right move
 * along it and reach Later (the plan's "A video's own sound offset": in ⁝ a remote could not).
 */
export function OffsetControl(props: {
  readonly offsetMs: number;
  readonly onMove: (stepMs: number) => void;
}): JSX.Element {
  const { t, i18n } = useTranslation();
  const { offsetMs, onMove } = props;
  const seconds = tenthsText(Math.abs(offsetMs) / 1000, i18n.language);
  return (
    <Stepper
      label={t("play.subtitles.timing")}
      fieldLabel={t("play.subtitles.timingField")}
      valueText={
        offsetMs > 0
          ? t("play.subtitles.showLater", { seconds })
          : t("play.subtitles.showEarlier", { seconds })
      }
      value={offsetMs}
      min={-longestSubtitleOffsetMs}
      max={longestSubtitleOffsetMs}
      step={offsetStepMs}
      unit={t("play.subtitles.unit")}
      stepDownLabel={t("play.subtitles.earlier")}
      stepUpLabel={t("play.subtitles.later")}
      shownIn={inSeconds}
      isPlusShown
      onChange={(next) => {
        onMove(next - offsetMs);
      }}
    />
  );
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
