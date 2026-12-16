// SPDX-License-Identifier: MPL-2.0

import { useSyncExternalStore } from "react";

import { inputModeNow, isOnTelevision, watchInputMode } from "./input-mode.ts";
import { isPhoneWidth, watchPhoneWidth } from "./phone-width.ts";

/*
 * The one answer to "which device is this", for the code and the stylesheets alike (D734): how the
 * person presses (input-mode.ts) and the device's form, written on the document's root as it is
 * loaded and kept as either changes. A stylesheet reads the two attributes and asks no media query
 * of the pointer, of hovering or of a phone's width for itself (device-on-root.test.ts holds every
 * stylesheet to it): the queries disagreed with the code and with each other, a Fire TV's Silk
 * saying a pointer that hovers, and a dialog taking its narrow form at another width than the
 * navigation took a phone's.
 */

/**
 * A device's form: a television's whatever its width, else a phone's at a phone's width and a
 * desk's at any wider (D722 §1), so a phone on its side is a desk.
 */
export type DeviceForm = "television" | "phone" | "desk";

/** The form of a device that is or is not a television, at a phone's width or wider. */
export function deviceForm(device: {
  readonly isTelevision: boolean;
  readonly isPhoneWidth: boolean;
}): DeviceForm {
  if (device.isTelevision) {
    return "television";
  }
  return device.isPhoneWidth ? "phone" : "desk";
}

/** This device's form now. */
function deviceFormNow(): DeviceForm {
  return deviceForm({ isTelevision: isOnTelevision(), isPhoneWidth: isPhoneWidth() });
}

/**
 * This device's form (deviceFormNow), drawn again as the window's width crosses a phone's: a window
 * dragged narrow, a phone turned on its side. What chooses the navigation's form (D722 §1).
 */
export function useDeviceForm(): DeviceForm {
  // Drawn to a string, as a test draws a page, it answers as it does in a window.
  return useSyncExternalStore(watchPhoneWidth, deviceFormNow, deviceFormNow);
}

/** The root's attribute saying how the person presses: an InputMode. */
export const inputAttribute = "data-input";

/** The root's attribute saying the device's form: a DeviceForm. */
export const formAttribute = "data-form";

/** Writes the two answers on the document's root, where there is a document. */
function writeDeviceOnRoot(): void {
  if (typeof document === "undefined") {
    return;
  }
  document.documentElement.setAttribute(inputAttribute, inputModeNow());
  document.documentElement.setAttribute(formAttribute, deviceFormNow());
}

let isWatching = false;

/**
 * Writes the device on the root now, and from the first call on as its pointer or its width
 * changes. The app does it as this module loads; a test's mount asks again, having named another
 * device since.
 */
export function keepDeviceOnRoot(): void {
  writeDeviceOnRoot();
  if (!isWatching) {
    isWatching = true;
    watchInputMode(writeDeviceOnRoot);
    watchPhoneWidth(writeDeviceOnRoot);
  }
}

keepDeviceOnRoot();
