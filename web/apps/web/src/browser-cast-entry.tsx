// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";

import { AirPlayEntry } from "./airplay-entry.tsx";
import { ChromecastEntry } from "./chromecast-entry.tsx";

/**
 * The picker's one row of the browser's own device list (D740 §1; plans/playback-2026-12-17.md §4,
 * slice 4), named for the one picker this browser offers, "Find Chromecast…" or "Find AirPlay…" (the owner,
 * 2026-12-18): Chrome's picker where chromecast is given, which Chrome
 * alone offers (google-cast.ts's isChromeBrowser), else AirPlay's, which Safari alone offers
 * (AirPlayEntry), and nothing where the browser offers neither. No browser offers both: Chrome's
 * picker needs Chrome's brand, AirPlay's WebKit's playback target event, which Chrome has not.
 */
export function BrowserCastEntry(props: {
  /** Chrome's picker, where the page offers it: as ChromecastEntry takes it. */
  readonly chromecast:
    { readonly isStale: boolean; readonly onCast: (showsLog: boolean) => void } | undefined;
  /** AirPlay's, where the page may offer it, told (onPressed) as it is pressed. */
  readonly airPlay: { readonly onPressed?: (() => void) | undefined } | undefined;
}): JSX.Element | null {
  if (props.chromecast !== undefined) {
    return <ChromecastEntry {...props.chromecast} />;
  }
  return props.airPlay === undefined ? null : <AirPlayEntry onPressed={props.airPlay.onPressed} />;
}
