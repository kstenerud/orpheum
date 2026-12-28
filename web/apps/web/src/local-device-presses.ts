// SPDX-License-Identifier: MPL-2.0

/**
 * What a device's details do (D875; plans/local-devices.md §2–§5): which buttons it offers, live; a
 * press that asks first where another film would stop (asks), and goes ahead otherwise; and the
 * question, which answers for what it showed, closing as that changes (§5).
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAirPlayHere } from "./airplay-here.ts";
import { useCastEnding } from "./cast-ending.ts";
import { actionsOf, asks, type Action, type DeviceRow } from "./local-devices.ts";
import type { LocalDevicesShown } from "./local-devices-sheet.ts";
import { pressedOf, questionOf, type Pressed, type Question } from "./local-devices-words.ts";
import { useMove } from "./take-over.ts";

/** The question a press asked, as shown. */
interface Asked {
  readonly action: Action;
  readonly question: Question;
}

/** A device's details as drawn. */
export interface DetailsShown {
  readonly actions: readonly Action[];
  readonly pressed: Pressed;
  /** The question open in details' place; none while details show. */
  readonly asked: Asked | undefined;
  /** A button's press: asks first where another film would stop (§5), else goes ahead. */
  readonly press: (action: Action) => void;
  /** The question's action, pressed. */
  readonly confirm: () => void;
  /** The question's Cancel: back to details. */
  readonly cancel: () => void;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
}

/** The key a question is known by: its words, which name the film, the cast and the receiver. */
function keyOf(question: Question | undefined): string {
  return JSON.stringify(question ?? null);
}

/** What each button does, and whether one is under way or failed. */
interface Runs {
  readonly run: (action: Action) => void;
  readonly isBusy: boolean;
  readonly problem: string | undefined;
}

/**
 * Each button's doing for row (§3, §4): a move, a cast to it, the end of this device's cast, the one
 * it sends or the one it takes, or AirPlay's controls.
 */
function useRuns(row: DeviceRow, shown: LocalDevicesShown, onClose: () => void): Runs {
  const { here, listed } = shown;
  const moving = useMove(pressedOf(row, here, listed).moved, onClose);
  const sent = useCastEnding(here.sending?.castId ?? 0, "stopped");
  const taken = useCastEnding(here.receiving?.castId ?? 0, "takenBack");
  const airPlay = useAirPlayHere();
  const ways: Record<Action, () => void> = {
    takeOverCast: () => {
      moving.move("takeOverCast");
    },
    moveHere: () => {
      moving.move("moveHere");
    },
    moveTo: () => {
      moving.move("moveTo");
    },
    castTo: () => {
      shown.casting.castTo(row);
      shown.pick(undefined); // the list, which says the cast's asking
    },
    stopCasting: sent.end,
    stopCastingHere: taken.end,
    airPlayControls: () => {
      airPlay?.showControls();
      onClose(); // AirPlay's picker shows over the page, never under the sheet (D523 §6)
    },
  };
  return {
    run: (action) => {
      ways[action]();
    },
    isBusy: moving.isBusy || sent.isBusy || taken.isBusy,
    problem: moving.problem ?? sent.problem ?? taken.problem,
  };
}

/**
 * The details of row, in Local devices as shown; onClose closes the sheet, as a move goes to the
 * film's page.
 */
export function useDetails(
  row: DeviceRow,
  shown: LocalDevicesShown,
  onClose: () => void,
): DetailsShown {
  const { t } = useTranslation();
  const { here, listed } = shown;
  const pressed = pressedOf(row, here, listed);
  const actions = actionsOf(row, here, listed);
  const runs = useRuns(row, shown, onClose);
  const [askedKey, setAskedKey] = useState<{ action: Action; key: string } | undefined>(undefined);
  const run = (action: Action): void => {
    setAskedKey(undefined);
    runs.run(action);
  };
  const question = askedKey === undefined ? undefined : questionOf(t, askedKey.action, pressed);
  const isStillAsked =
    askedKey !== undefined && actions.includes(askedKey.action) && keyOf(question) === askedKey.key;
  return {
    actions,
    pressed,
    asked:
      isStillAsked && question !== undefined ? { action: askedKey.action, question } : undefined,
    press: (action) => {
      const asking = asks(action, row, here) ? questionOf(t, action, pressed) : undefined;
      if (asking === undefined) {
        run(action);
      } else {
        setAskedKey({ action, key: keyOf(asking) });
      }
    },
    confirm: () => {
      if (askedKey !== undefined) {
        run(askedKey.action);
      }
    },
    cancel: () => {
      setAskedKey(undefined);
    },
    isBusy: runs.isBusy,
    problem: runs.problem,
  };
}
