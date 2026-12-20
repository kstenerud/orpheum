// SPDX-License-Identifier: MPL-2.0

import { Suspense, type JSX } from "react";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { usePrefetchedHostedDetails } from "./hosted-details.ts";
import { NowPlaying } from "./now-playing-code.tsx";
import { IdleBar, type BarForm } from "./now-playing-idle.tsx";
import { useLive } from "./page-live.ts";
import { useKeptInPictureInPicture } from "./picture-in-picture-kept.ts";
import { LaterScreen, ScreenCodeCatch } from "./screen-load.tsx";
import {
  closeSessionPanel,
  useClosesThePanelOnceNothingIsOn,
  useSessionSheetOpen,
} from "./session-panel-open.ts";
import { SessionSheet } from "./start-dialog-code.tsx";
import { useMembership } from "./together-membership.ts";

/**
 * The bar of what plays (D722 §6, D752), on every page but a television's, the Play page's and a
 * Watch Together guest's own among them, which the frame decides (app-shell.tsx, app.tsx): idle while
 * this device sends no cast a receiver has taken, is in no Watch Together session and plays no film
 * in picture-in-picture (R41, picture-in-picture-kept.ts) (now-playing-idle.tsx), the last played
 * and the chips; with any, the playing bar (now-playing-bar.tsx), its
 * code loading with the idle bar in its place. This and the idle bar load in a chunk of their own,
 * after the page (now-playing-place-code.tsx), the playing bar in another. hasLastPlayed: whether the
 * idle bar may show the last thing played. The frame makes its room by its class (now-playing.css).
 */
export function NowPlayingPlace(props: {
  readonly form: BarForm;
  readonly hasLastPlayed: boolean;
}): JSX.Element {
  const { sending } = useLive();
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useMembership(browserStorage, "viewer") !== undefined;
  usePrefetchedHostedDetails(); // the company chip opens the session's dialog with them at hand
  const isInPictureInPicture = useKeptInPictureInPicture() !== undefined;
  const isOn = sending?.isAccepted === true || isHosting || isViewing || isInPictureInPicture;
  useClosesThePanelOnceNothingIsOn(isHosting || isViewing);
  const idle = <IdleBar form={props.form} hasLastPlayed={props.hasLastPlayed} />;
  return (
    <>
      {isOn ? (
        <ScreenCodeCatch resetKey="now-playing">
          <Suspense fallback={idle}>
            <NowPlaying form={props.form} hasLastPlayed={props.hasLastPlayed} />
          </Suspense>
        </ScreenCodeCatch>
      ) : (
        idle
      )}
      <SessionPanel />
    </>
  );
}

/**
 * Watch Together's dialog while the tab's session panel is open (session-panel-open.ts): the company
 * chip's press, or an old address of the pages it replaced. Drawn beside the bar, not in it, so a
 * session started in it, which turns the idle bar to the playing one, keeps it where it stood.
 */
export function SessionPanel(): JSX.Element | null {
  const opened = useSessionSheetOpen();
  return opened === undefined ? null : (
    <LaterScreen resetKey="session-sheet">
      <SessionSheet section={opened.section} film={opened.film} onClose={closeSessionPanel} />
    </LaterScreen>
  );
}
