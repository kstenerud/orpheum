// SPDX-License-Identifier: MPL-2.0

import { useState, useSyncExternalStore } from "react";

import { matchesMedia } from "./device-description.ts";
import { installOffer, subscribeToInstallOffer, takeInstallOffer } from "./install-offer.ts";

/**
 * Installing the client as an app of its own, from This device (D715 §2–§4): by the browser's
 * `navigator.install()`, which installs the app of the page's own manifest (public/
 * manifest.webmanifest, whose `id` names it, D715 §1) and shows the browser's own prompt; or, in a
 * browser without it, by the prompt of the offer it made by `beforeinstallprompt`
 * (install-offer.ts), the same button pressed the same way. The research:
 * docs/contributors/design/research/install-button-2026-12-14.md §2 and
 * install-beyond-chrome-2027-01-01.md §1.
 */

/** The display mode of a page that is the installed app's own window: a justified constant. */
const installedAppQuery = "(display-mode: standalone)";

/** Whether the browser has `navigator.install` (its prototype's, as Chrome's guidance asks). */
function hasInstallCall(): boolean {
  return typeof Reflect.get(Navigator.prototype, "install") === "function";
}

/**
 * Whether installing could work from this page, whatever way the browser has (D715 §3): it is not
 * already the installed app's window, and it is not inside a frame, where the call is refused.
 */
function isInstallablePage(): boolean {
  return !matchesMedia(installedAppQuery) && window === window.top;
}

/**
 * Asks the browser to install the client, its own prompt saying the rest: by `navigator.install()`
 * where it has it, else by the offer it made, which the press uses up. Called in the press itself,
 * before any await: either needs the press's activation. A refusal says nothing, an AbortError (the
 * person said no) above all: the browser's prompt has already told the person.
 */
function installTheClient(): void {
  const install: unknown = Reflect.get(navigator, "install");
  if (typeof install !== "function") {
    takeInstallOffer()?.();
    return;
  }
  const asked: unknown = Reflect.apply(install, navigator, []);
  if (asked instanceof Promise) {
    asked.catch(() => undefined);
  }
}

/** This page's installing: whether it can work here now, and the press. */
interface AppInstall {
  readonly canInstall: boolean;
  readonly install: () => void;
}

/** Whether the browser's offer to install is kept now (install-offer.ts), for a drawing. */
function hasInstallOffer(): boolean {
  return installOffer() !== undefined;
}

/**
 * Whether installing can work here, and the press that installs: the page and the browser's
 * `navigator.install` read as the page is first drawn, and the browser's offer followed, as it comes
 * after the first drawing and goes with a press or an install (a drawing reads only state, D650 §3).
 * Nothing asks to install but the press (D715 §4).
 */
export function useAppInstall(): AppInstall {
  const [isInstallable] = useState(isInstallablePage);
  const [hasCall] = useState(hasInstallCall);
  const hasOffer = useSyncExternalStore(subscribeToInstallOffer, hasInstallOffer);
  return { canInstall: isInstallable && (hasCall || hasOffer), install: installTheClient };
}
