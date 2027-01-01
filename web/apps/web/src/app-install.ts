// SPDX-License-Identifier: MPL-2.0

import { useState } from "react";

import { matchesMedia } from "./device-description.ts";

/**
 * Installing the client as an app of its own, from This device (D715 §2–§4): by the browser's
 * `navigator.install()`, which installs the app of the page's own manifest (public/
 * manifest.webmanifest, whose `id` names it, D715 §1) and shows the browser's own prompt. The
 * research: docs/contributors/design/research/install-button-2026-12-14.md §2.
 */

/** The display mode of a page that is the installed app's own window: a justified constant. */
const installedAppQuery = "(display-mode: standalone)";

/**
 * Whether installing can work from this page (D715 §3): the browser has `navigator.install` (its
 * prototype's, as Chrome's guidance asks), the page is not already the installed app's window, and
 * it is not inside a frame, where the call is refused.
 */
function canInstallHere(): boolean {
  const hasInstall = typeof Reflect.get(Navigator.prototype, "install") === "function";
  return hasInstall && !matchesMedia(installedAppQuery) && window === window.top;
}

/**
 * Asks the browser to install the client, its own prompt saying the rest. Called in the press
 * itself, before any await: the call needs the press's activation. A refusal says nothing, an
 * AbortError (the person said no) above all: the browser's prompt has already told the person.
 */
function installTheClient(): void {
  const install: unknown = Reflect.get(navigator, "install");
  if (typeof install !== "function") {
    return;
  }
  const asked: unknown = Reflect.apply(install, navigator, []);
  if (asked instanceof Promise) {
    asked.catch(() => undefined);
  }
}

/** This page's installing: whether it can work here (canInstallHere), read once, and the press. */
interface AppInstall {
  readonly canInstall: boolean;
  readonly install: () => void;
}

/**
 * Whether installing can work here, read as the page is first drawn (a drawing reads only state,
 * D650 §3), and the press that installs. Nothing asks to install but the press (D715 §4).
 */
export function useAppInstall(): AppInstall {
  const [canInstall] = useState(canInstallHere);
  return { canInstall, install: installTheClient };
}
