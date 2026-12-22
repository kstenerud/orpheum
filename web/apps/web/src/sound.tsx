// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useIsGuest } from "./play-guest.ts";
import {
  useOwnChoiceKeeping,
  useSoundRangeModeKeeping,
  type OwnChoice,
} from "./own-sound-keeping.ts";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import { useSoundPart } from "./sound-panel.ts";
import { Switch } from "./switch.tsx";
import type { SoundRangeMode } from "./own-sound-keeping.ts";
import type { OwnChoiceState, SoundRangeModeState } from "./own-sound-keeping.ts";

/** The dialogue boost's switch, held by whoever holds the choice. */
export function BoostBox(props: { readonly state: OwnChoiceState }): JSX.Element {
  const { t } = useTranslation();
  return <OwnChoiceBox label={t("play.boost")} state={props.state} />;
}

/** What one of the person's own choices starts as, and what follows its switching. */
export interface OwnChoiceWays {
  readonly isInitiallyOn: boolean;
  readonly onSwitched: (isOn: boolean) => void;
  readonly onKept?: ((isOn: boolean) => void) | undefined;
  /**
   * Keeps the choice where no person's preferences do: a Watch Together guest's, kept by their
   * GuestSoundKeeper (D598 §2); undefined, it is kept as the person's (PUT /me/preferences).
   */
  readonly keep?: ((isOn: boolean) => Promise<void>) | undefined;
}

/**
 * One of the person's own choices, starting as they left it: switching it acts at once, through
 * onSwitched, and is kept for every file, onKept following once it is. While isOffered, as it is
 * unless said, a cast's remote shows it and works it, as a press here would (sound-panel.ts),
 * whether or not its switch is drawn.
 */
export function useOwnChoice(
  choice: OwnChoice,
  ways: OwnChoiceWays & { readonly isOffered?: boolean },
): OwnChoiceState {
  const { t } = useTranslation();
  const keepOwnChoice = useOwnChoiceKeeping();
  const [isOn, setIsOn] = useState(ways.isInitiallyOn);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const switchTo = (isNowOn: boolean): void => {
    setIsOn(isNowOn);
    ways.onSwitched(isNowOn);
    (ways.keep?.(isNowOn) ?? keepOwnChoice(choice, isNowOn)).then(
      () => {
        setProblem(undefined);
        ways.onKept?.(isNowOn);
      },
      (cause: unknown) => {
        setProblem(problemText(t, cause));
      },
    );
  };
  // A guest is refused the person's preferences it would keep (D469 §4, D471), so its remote is
  // offered no choice: a Watch Together guest's own is worked on their page alone (D598 §2).
  const isGuest = useIsGuest();
  const isOffered = ways.isOffered !== false && !isGuest;
  useSoundPart(isOffered ? { kind: "boost", isOn } : undefined, (chosen) => {
    if ("isOn" in chosen && chosen.isOn !== isOn) {
      switchTo(chosen.isOn);
    }
  });
  return { isOn, switchTo, problem };
}

/**
 * The switch of one of the person's own choices (switch.tsx: it applies at once), whoever holds the
 * choice, and what failed.
 */
function OwnChoiceBox(props: {
  readonly label: string;
  /** What the switch says in brackets after its label: the Sound menu's levelling, the gain it adds. */
  readonly status?: string | undefined;
  readonly state: OwnChoiceState;
}): JSX.Element {
  const { isOn, switchTo, problem } = props.state;
  return (
    <>
      <Switch label={props.label} status={props.status} isOn={isOn} onSwitch={switchTo} />
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}

/**
 * The device's sound range, starting as the playback was made: another chosen is kept for this
 * device, not the person's others (the server keeps it at the device's scope, D103), or by keep
 * where it is given, a Watch Together guest's (D598 §2), and onKept follows once it is, for the
 * film to be asked for again with its sound made at the new range, as the boost over the original
 * is (D336 §3, §5).
 */
export function useSoundRangeModeChoice(
  initial: SoundRangeMode,
  onKept: (soundRangeMode: SoundRangeMode) => void,
  keep?: (soundRangeMode: SoundRangeMode) => Promise<void>,
): SoundRangeModeState {
  const { t } = useTranslation();
  const keepSoundRangeMode = useSoundRangeModeKeeping();
  const [current, setCurrent] = useState(initial);
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const choose = (soundRangeMode: SoundRangeMode): void => {
    if (soundRangeMode === current) {
      return;
    }
    setCurrent(soundRangeMode);
    (keep?.(soundRangeMode) ?? keepSoundRangeMode(soundRangeMode)).then(
      () => {
        setProblem(undefined);
        onKept(soundRangeMode);
      },
      (cause: unknown) => {
        setProblem(problemText(t, cause));
      },
    );
  };
  return { current, choose, problem };
}
