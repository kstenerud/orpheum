// SPDX-License-Identifier: MPL-2.0

import { useMemo } from "react";

import {
  deviceNow,
  useDevice,
  watchDevice,
  type DeviceDescription,
  type InputMode,
} from "./device-description.ts";

/*
 * The interface's choices made from what the device is, in one place (D914 §2): the device's
 * description is reality (device-description.ts), and this is what the interface makes of it, a
 * plain function of it (layoutOf), so no two parts of the page can decide differently, one taking
 * the device for a television and another for a phone. Only this file reads the description
 * (device-description.test.ts holds every source to it); components ask useLayout, code that is no
 * drawing layoutNow. The form and how the person presses are written on the document's root for
 * the stylesheets (D734), which ask no media query of the device for themselves
 * (layout-decision.test.ts holds every stylesheet to it).
 */

/**
 * The interface's form: a television's whatever its window, a phone's in a window as narrow as a
 * phone's, a phone on its side a desk's (D722 §1), a tablet's on a tablet (laid out as a desk's
 * until the owner chooses its own look, D914 §3), and a desk's on a computer.
 */
export type LayoutForm = "television" | "phone" | "tablet" | "desk";

/** The device a row of posters is sized for (magnification.ts): its screen's kind. */
export type PostersKind = "phone" | "tablet" | "television" | "desktop";

/** What the interface makes of the device (layoutOf). */
export interface Layout {
  readonly form: LayoutForm;
  /** How the person presses: a television's remote drives the page by its arrows. */
  readonly input: InputMode;
  /** The device held upright: the player leaves full screen as it is turned so (R58). */
  readonly isUpright: boolean;
  /**
   * The player's controls under the picture out of full screen (D555 §8): a device held upright, or
   * a window as narrow as a phone's whatever presses it (R42); else over it.
   */
  readonly hasControlsUnderThePicture: boolean;
  /**
   * The player's stage filling the screen: a television's, and a phone's on its side, pressed by a
   * finger in a window as short as a phone's on its side (R58).
   */
  readonly isStageFilled: boolean;
  /**
   * Manage's list alone, its page opened from it: in a window as narrow as a phone's or as short as
   * one's on its side, where a phone on its side has the rail and no room for a list beside a page
   * (D722 §9).
   */
  readonly isListAlone: boolean;
  /** The screen a row of posters is sized for (magnification.ts): the device's, not its window's. */
  readonly posters: PostersKind;
}

/** The posters' kind of each kind of device. */
const postersOf: Readonly<Record<DeviceDescription["kind"], PostersKind>> = {
  television: "television",
  phone: "phone",
  tablet: "tablet",
  computer: "desktop",
};

/** The form of a device (LayoutForm). */
function formOf(device: DeviceDescription): LayoutForm {
  if (device.kind === "television") {
    return "television";
  }
  if (device.isNarrow) {
    return "phone";
  }
  return device.kind === "tablet" ? "tablet" : "desk";
}

/** What the interface makes of the device described (D914 §2). */
export function layoutOf(device: DeviceDescription): Layout {
  const form = formOf(device);
  const isPhoneOnItsSide = device.input === "touch" && !device.isUpright && device.isShort;
  return {
    form,
    input: device.input,
    isUpright: device.isUpright,
    hasControlsUnderThePicture: device.isUpright || device.isNarrow,
    isStageFilled: form === "television" || isPhoneOnItsSide,
    isListAlone: device.isNarrow || device.isShort,
    posters: postersOf[device.kind],
  };
}

/** The layout now, for code that is no drawing; a drawing asks useLayout. */
export function layoutNow(): Layout {
  return layoutOf(deviceNow());
}

/**
 * The layout (layoutOf), drawn again as the device changes: a window dragged narrow, a phone turned,
 * a pointer come or gone.
 */
export function useLayout(): Layout {
  const device = useDevice();
  return useMemo(() => layoutOf(device), [device]);
}

/** The root's attribute saying how the person presses: an InputMode. */
export const inputAttribute = "data-input";

/** The root's attribute saying the interface's form: a LayoutForm. */
export const formAttribute = "data-form";

/** Writes the two answers on the document's root, where there is a document. */
function writeLayoutOnRoot(): void {
  if (typeof document === "undefined") {
    return;
  }
  const layout = layoutNow();
  document.documentElement.setAttribute(inputAttribute, layout.input);
  document.documentElement.setAttribute(formAttribute, layout.form);
}

let isWatching = false;

/**
 * Writes the layout on the root now, and from the first call on as the device changes. The app does
 * it as this module loads; a test's mount asks again, having named another device since.
 */
export function keepLayoutOnRoot(): void {
  writeLayoutOnRoot();
  if (!isWatching) {
    isWatching = true;
    watchDevice(writeLayoutOnRoot);
  }
}

keepLayoutOnRoot();
