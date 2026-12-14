// SPDX-License-Identifier: MPL-2.0

import { Suspense, type JSX } from "react";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { usePrefetchedHostedDetails } from "./hosted-details.ts";
import type { NavigationForm } from "./navigation-places.ts";
import { NowPlaying } from "./now-playing-code.tsx";
import { useLive } from "./page-live.ts";
import { ScreenCodeCatch } from "./screen-load.tsx";
import { useClosesTheCardOnceNothingIsOn, useSessionCardShown } from "./session-card-open.ts";
import { useMembership } from "./together-membership.ts";

/**
 * Where the bar of what plays elsewhere stands in the frame (D722 §6): nothing while this device
 * sends no cast a receiver has taken and is in no Watch Together session, its code not asked for;
 * with either, the bar (now-playing-bar.tsx), its code loading with nothing in its place, a page
 * needing no word of a bar not there yet. It stays while the devices of the card's Change device are
 * shown, which outlast the cast they replace. Never drawn on a television or over a Play page, which
 * the frame decides (app-shell.tsx). The frame makes its room by its class (now-playing.css).
 */
export function NowPlayingPlace(props: {
  readonly form: Exclude<NavigationForm, "television">;
}): JSX.Element | null {
  const { sending } = useLive();
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useMembership(browserStorage, "viewer") !== undefined;
  const shown = useSessionCardShown();
  usePrefetchedHostedDetails(); // the card's Invite opens the session's dialog with them at hand
  const isOn = sending?.isAccepted === true || isHosting || isViewing;
  useClosesTheCardOnceNothingIsOn(isOn);
  if (!isOn && shown?.part !== "devices") {
    return null;
  }
  return (
    <ScreenCodeCatch resetKey="now-playing">
      <Suspense fallback={null}>
        <NowPlaying form={props.form} />
      </Suspense>
    </ScreenCodeCatch>
  );
}
