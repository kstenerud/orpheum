// SPDX-License-Identifier: MPL-2.0

import "./subtitles.css";
import "./play-words.ts";

import { subtitleTrackKey } from "@orpheum/sdk";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Stepper } from "./stepper.tsx";
import { tenthsText } from "./number-text.ts";
import { ActionChooser, currentLabelOf, type ActionChoice } from "./route-chooser.tsx";
import { StatusNote } from "./status-note.tsx";
import {
  useTrackLabel,
  useSubtitlesWorkedByARemote,
  type SubtitleChoice,
} from "./subtitle-choice.ts";

/** How far one press of the offset buttons moves the subtitles, in milliseconds. */
const offsetStepMs = 100;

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

export type { TrackKey } from "./file-subtitle-keeping.ts";

/** A playing video's subtitle choice, for the files that took it from here (subtitle-choice.ts). */
export {
  reportSubtitleFailure,
  useSubtitleChoice,
  useSubtitlesWorkedByARemote,
  useTrackLabel,
  type FilePreferences,
  type SubtitleChoice,
  type SubtitleTrack,
} from "./subtitle-choice.ts";
