// SPDX-License-Identifier: MPL-2.0

/**
 * Local devices' words (plans/local-devices.md §9): a row's State line, each button's name and its
 * line under it, and each question a press asks (§5). Pure, of the data local-devices.ts makes.
 */

import type { TFunction } from "i18next";

import { stopCastingQuestion } from "./cast-ending.ts";
import { clockText } from "./date-time-text.ts";
import type { Action, DeviceRow, Here, ShownFilm } from "./local-devices.ts";
import { airPlayName, movedFromOf, movedOf } from "./local-devices.ts";
import type { DevicePlaying, LocalDevice } from "./my-playing.ts";
import "./cast-words.ts";
import "./take-over-words.ts";

/** What a press on a row names: the row, the film it moves, where that plays, and this device. */
export interface Pressed {
  readonly row: DeviceRow;
  /** The film the press moves, as the core lists it; none for an idle device. */
  readonly moved: DevicePlaying | undefined;
  /** The name of the device whose film it is: the row's, or its sender's ("as its sender", §3). */
  readonly movedFrom: string;
  readonly here: Here;
}

/** A row's name: This device's, "This TV" on a television (§1), else the device's own. */
export function rowNameOf(t: TFunction, row: DeviceRow, isOnTelevision: boolean): string {
  if (!row.isThisDevice) {
    return row.name;
  }
  return t(isOnTelevision ? "localDevices.thisTelevision" : "localDevices.thisDevice");
}

/** What a press on row names, from the core's list as last read (listed). */
export function pressedOf(row: DeviceRow, here: Here, listed: readonly LocalDevice[]): Pressed {
  return { row, moved: movedOf(row, listed), movedFrom: movedFromOf(row, listed), here };
}

/** A row's State line: its state, then where its film goes, which the status blue draws. */
export interface StateLine {
  readonly state: string;
  readonly link: string | undefined;
}

/**
 * A row's State (§1): connecting while its cast is asked, or waiting for OK on its receiver; Playing or Paused with on ‹receiver› or
 * from ‹device›; Ready on or Ready for where a cast has no film yet; else Idle, the film this device
 * last played too.
 */
export function stateLineOf(t: TFunction, row: DeviceRow): StateLine {
  const { film, link } = row;
  if (row.starting !== undefined && link !== undefined) {
    const words = row.starting === "waitingForOK" ? "cast.waitingForOK" : "cast.connecting";
    return { state: t(words, { name: link.name }), link: undefined };
  }
  if (film === undefined || film.isIdle === true) {
    return filmlessLineOf(t, link);
  }
  const state = t(film.isPlaying ? "localDevices.playing" : "localDevices.paused");
  if (link === undefined) {
    return { state, link: undefined };
  }
  const way = link.way === "on" ? "localDevices.on" : "localDevices.from";
  return { state, link: t(way, { name: link.name }) };
}

/** The State of a row with no film on a screen: Ready on or Ready for where a cast has none yet, else Idle. */
function filmlessLineOf(t: TFunction, link: DeviceRow["link"]): StateLine {
  if (link === undefined) {
    return { state: t("localDevices.idle"), link: undefined };
  }
  const ready = link.way === "on" ? "localDevices.readyOn" : "localDevices.readyFor";
  return { state: t(ready, { name: link.name }), link: undefined };
}

/**
 * A device's State line in its details (§2): its row's, with the time before it where its film plays
 * or waits and its length is known: `4:20 / 9:56 · Paused` and the row's on or from.
 */
export function timedStateLineOf(t: TFunction, row: DeviceRow, locale: string): StateLine {
  const line = stateLineOf(t, row);
  const { film } = row;
  const isStarting = row.starting !== undefined && row.link !== undefined;
  if (film === undefined || isStarting || film.durationMs <= 0) {
    return line;
  }
  const at = clockText(film.positionMs, locale);
  const length = clockText(film.durationMs, locale);
  return { ...line, state: t("localDevices.times", { at, length, state: line.state }) };
}

/** Where the film a press moves plays now (§9's {{there}}): its receiver, or the device itself. */
function thereOf(pressed: Pressed): string {
  const receiver = pressed.moved?.receiver;
  if (receiver === undefined) {
    return pressed.row.name;
  }
  return receiver.kind === "airPlay" ? airPlayName : (receiver.name ?? pressed.row.name);
}

/** The film a press moves, by name. */
function filmOf(pressed: Pressed): string {
  return pressed.moved?.filmName ?? pressed.row.film?.title ?? "";
}

/** The receiver this device casts to, by name (§9's {{mine}}). */
function mineOf(here: Here): string {
  return here.sending?.receiverName ?? "";
}

/** The line, under Take over cast or Move here, saying this device's film stops (§9). */
function ownStopsLine(t: TFunction, here: Here, own: ShownFilm): string {
  if (here.receiving !== undefined) {
    return t("localDevices.ask.ownGoesBack", {
      own: own.title,
      sender: here.receiving.fromDeviceName,
    });
  }
  return here.sending === undefined
    ? t("localDevices.line.ownStopsHere", { own: own.title })
    : t("localDevices.line.ownStopsOn", { own: own.title, mine: mineOf(here) });
}

/** Move here's or Move to's own line: waits paused where the film moved stands paused (§9). */
function moveLine(t: TFunction, action: "moveHere" | "moveTo", pressed: Pressed): string {
  const isPaused = pressed.moved?.isPlaying === false;
  const mine = mineOf(pressed.here);
  if (action === "moveHere") {
    return t(isPaused ? "localDevices.line.moveHerePaused" : "localDevices.line.moveHere");
  }
  return t(isPaused ? "localDevices.line.moveToPaused" : "localDevices.line.moveTo", { mine });
}

/** Cast to's first line: what plays there, and from where (§9). */
function castToFirstLine(t: TFunction, here: Here): string {
  if (here.film === undefined) {
    return t("localDevices.line.castToNothing");
  }
  return here.sending === undefined
    ? t("localDevices.line.castTo")
    : t("localDevices.line.castToMoves", { mine: mineOf(here) });
}

/** Cast to's line: what plays there, then which film stops there (§9). */
function castToLines(t: TFunction, pressed: Pressed): string[] {
  const { here, row } = pressed;
  const first = castToFirstLine(t, here);
  return row.film === undefined
    ? [first]
    : [first, t("localDevices.line.filmStops", { film: row.film.title })];
}

/** Stop casting's line: this device's film coming back, or the receiver let go with none (§9). */
function stopCastingLine(t: TFunction, here: Here): string {
  const own = here.film;
  if ((here.sending?.fileId ?? 0) === 0 || own === undefined) {
    return t("localDevices.line.stopCastingNothing", { mine: mineOf(here) });
  }
  return t(
    own.isPlaying ? "localDevices.line.stopCasting" : "localDevices.line.stopCastingPaused",
    { own: own.title },
  );
}

/** A move's line, then this device's film's where one stops (§9). */
function moveLines(t: TFunction, action: Action, pressed: Pressed): string[] {
  const { here } = pressed;
  const first =
    action === "takeOverCast"
      ? t("localDevices.line.takeOverCast", { there: thereOf(pressed) })
      : moveLine(t, action === "moveTo" ? "moveTo" : "moveHere", pressed);
  const own = here.film;
  if (own === undefined) {
    return [first];
  }
  return [
    first,
    action === "moveTo"
      ? t("localDevices.line.ownStops", { own: own.title })
      : ownStopsLine(t, here, own),
  ];
}

/** A button of details: its name, and its lines under it (§2, §9). */
export interface ButtonWords {
  readonly label: string;
  readonly lines: readonly string[];
}

/** The words of action's button in the details of pressed's row (§9). */
export function buttonWordsOf(t: TFunction, action: Action, pressed: Pressed): ButtonWords {
  const { here, row } = pressed;
  switch (action) {
    case "takeOverCast":
      return { label: t("localDevices.button.takeOverCast"), lines: moveLines(t, action, pressed) };
    case "moveHere":
      return { label: t("localDevices.button.moveHere"), lines: moveLines(t, action, pressed) };
    case "moveTo":
      return {
        label: t("localDevices.button.moveTo", { mine: mineOf(here) }),
        lines: moveLines(t, action, pressed),
      };
    case "castTo":
      return {
        label: t("localDevices.button.castTo", { device: row.name }),
        lines: castToLines(t, pressed),
      };
    case "stopCasting":
      return { label: t("cast.stop"), lines: [stopCastingLine(t, here)] };
    case "stopCastingHere":
      return { label: t("cast.stopHere"), lines: [t("cast.stopHereConsequence")] };
    case "airPlayControls":
      return {
        label: t("cast.airPlayControls"),
        lines: [
          t(
            row.isThisDevice || row.kind === "airPlay"
              ? "localDevices.line.airPlay"
              : "localDevices.line.airPlayElsewhere",
          ),
        ],
      };
  }
}

/** A question a press asks (§5, §9), as ConfirmDialog takes it. */
export interface Question {
  readonly question: string;
  readonly consequence: string;
  readonly lines: readonly { readonly text: string; readonly isLoud: boolean }[];
  readonly confirmLabel: string;
  /** Stop casting's Keep casting (D822 §2); Cancel elsewhere. */
  readonly cancelLabel?: string;
  /** Whether its action is in the accent, not the irreversible red: all but Stop casting's (§5). */
  readonly isHarmless: boolean;
}

/** Plain lines under a question's consequence. */
function linesOf(texts: readonly string[]): Question["lines"] {
  return texts.map((text) => ({ text, isLoud: false }));
}

/** Cast to's question's first line: which film plays on device, and from where (§9). */
function castToConsequence(t: TFunction, here: Here, device: string): string {
  const own = here.film?.title;
  if (own === undefined) {
    return t("localDevices.ask.castToNothing", { device });
  }
  return here.sending === undefined
    ? t("localDevices.ask.castToOwn", { own, device })
    : t("localDevices.ask.castToMoves", { own, mine: mineOf(here), device });
}

/** Cast to's question's line saying how the film open on row stops (§9). */
function filmStopsLine(t: TFunction, row: DeviceRow): string {
  const film = row.film?.title ?? "";
  const sender = row.device?.sender?.name;
  if (sender !== undefined) {
    return t("localDevices.ask.filmStopsSender", { film, sender });
  }
  return row.link?.way === "on"
    ? t("localDevices.ask.filmStopsOn", { film, there: row.link.name })
    : t("localDevices.ask.filmStopsThere", { film });
}

/** Cast to's question (§9): what plays there, then which film stops there and how. */
function castToQuestion(t: TFunction, pressed: Pressed): Question {
  const { here, row } = pressed;
  const device = row.name;
  return {
    question: t("localDevices.ask.castTo", { device }),
    consequence: castToConsequence(t, here, device),
    lines: linesOf([filmStopsLine(t, row)]),
    confirmLabel: t("localDevices.ask.cast"),
    isHarmless: true,
  };
}

/** A question's line saying where this device's film, own, goes (§9). */
function ownStopsQuestionLine(t: TFunction, here: Here, own: string): string {
  if (here.receiving !== undefined) {
    return t("localDevices.ask.ownGoesBack", { own, sender: here.receiving.fromDeviceName });
  }
  return here.sending === undefined
    ? t("localDevices.ask.ownStopsHere", { own })
    : t("localDevices.ask.ownStopsOn", { own, mine: mineOf(here) });
}

/** The lines every question that takes a film over ends with: this device's film, the guests (§6, §9). */
function takeOverEnding(t: TFunction, here: Here): string[] {
  const own = here.film?.title;
  const ownLine = own === undefined ? [] : [ownStopsQuestionLine(t, here, own)];
  const guests =
    here.guests === undefined ? [] : [t("localDevices.ask.guests", { guests: here.guests })];
  return [...ownLine, ...guests];
}

/** The question and the first line of a question that takes a film over (§9). */
function takingWords(
  t: TFunction,
  action: "takeOverCast" | "moveHere" | "moveTo",
  pressed: Pressed,
): { readonly question: string; readonly consequence: string; readonly confirmLabel: string } {
  const film = filmOf(pressed);
  const there = thereOf(pressed);
  const mine = mineOf(pressed.here);
  const isPaused = pressed.moved?.isPlaying === false;
  switch (action) {
    case "takeOverCast":
      return {
        question: t("localDevices.ask.takeOverCast", { there }),
        consequence: t("localDevices.ask.takeOverCastLine", {
          film,
          there,
          device: pressed.movedFrom,
        }),
        confirmLabel: t("localDevices.button.takeOverCast"),
      };
    case "moveHere":
      return {
        question: t("localDevices.ask.moveHere", { film }),
        consequence: t(
          isPaused ? "localDevices.ask.moveHerePaused" : "localDevices.ask.moveHereLine",
          { there },
        ),
        confirmLabel: t("localDevices.button.moveHere"),
      };
    case "moveTo":
      return {
        question: t("localDevices.ask.moveTo", { film, mine }),
        consequence: t(isPaused ? "localDevices.ask.moveToPaused" : "localDevices.ask.moveToLine", {
          there,
          mine,
        }),
        confirmLabel: t("localDevices.ask.move"),
      };
  }
}

/**
 * The question action asks, pressed on a row (§9): undefined for AirPlay controls, which never asks.
 * Stop casting keeps its own look, Keep casting and the red Stop casting (D822 §2), its consequence
 * saying where this device's film goes.
 */
export function questionOf(t: TFunction, action: Action, pressed: Pressed): Question | undefined {
  const { here } = pressed;
  switch (action) {
    case "castTo":
      return castToQuestion(t, pressed);
    case "takeOverCast":
    case "moveHere":
    case "moveTo":
      return {
        ...takingWords(t, action, pressed),
        lines: linesOf(takeOverEnding(t, here)),
        isHarmless: true,
      };
    case "stopCasting": {
      const own = here.film;
      const mine = mineOf(here);
      return {
        ...stopCastingQuestion(t, mine),
        ...(own === undefined
          ? {}
          : {
              consequence: t(
                own.isPlaying
                  ? "localDevices.ask.stopCasting"
                  : "localDevices.ask.stopCastingPaused",
                { own: own.title, mine },
              ),
            }),
        lines: [],
        confirmLabel: t("cast.stop"),
        isHarmless: false,
      };
    }
    case "stopCastingHere":
      return {
        question: t("cast.stopHereQuestion"),
        consequence: t("cast.stopHereConsequence"),
        lines: [],
        confirmLabel: t("cast.stopHere"),
        isHarmless: false,
      };
    case "airPlayControls":
      return undefined;
  }
}
