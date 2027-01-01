// SPDX-License-Identifier: MPL-2.0

import { Suspense, type JSX } from "react";

import { tabStorage } from "./browser-storage.ts";
import { usePrefetchedHostedDetails } from "./hosted-details.ts";
import { NowPlaying } from "./now-playing-code.tsx";
import { IdleBar, type BarForm } from "./now-playing-idle.tsx";
import { useLive } from "./page-live.ts";
import { LaterScreen, ScreenCodeCatch } from "./screen-load.tsx";
import {
  closeSessionPanel,
  useClosesThePanelOnceNothingIsOn,
  useSessionSheetOpen,
} from "./session-panel-open.ts";
import { SessionSheet } from "./start-dialog-code.tsx";
import { useMembership, useViewerMembership } from "./together-membership.ts";

/**
 * The bar of what plays (D722 §6, D752), on every page, a television's too, the computer's (D777), the Play page's
 * and a Watch Together guest's own among them, which the frame decides (app-shell.tsx, app.tsx): idle while
 * this device sends no cast a receiver has taken and is in no Watch Together session
 * (now-playing-idle.tsx), the pill; with any, the playing bar (now-playing-bar.tsx), its
 * code loading with the idle bar in its place. This and the idle bar load in a chunk of their own,
 * after the page (now-playing-place-code.tsx), the playing bar in another. The frame makes its room by its class (now-playing.css).
 * isBarDrawn false (drawn unless said), on a Play page in every form (D913 §2) and on a television's
 * guest page, draws the session sheet alone: the player's overlay holds the pill that opens it there,
 * and a pill pressed with no sheet drawn did nothing (the owner, 2026-12-23).
 */
export function NowPlayingPlace(props: {
  readonly form: BarForm;
  readonly isBarDrawn?: boolean | undefined;
}): JSX.Element {
  const { sending } = useLive();
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useViewerMembership() !== undefined;
  usePrefetchedHostedDetails(); // the company chip opens the session's dialog with them at hand
  const isOn = sending?.isAccepted === true || isHosting || isViewing;
  useClosesThePanelOnceNothingIsOn(isHosting || isViewing);
  const idle = <IdleBar form={props.form} />;
  if (props.isBarDrawn === false) {
    // A session, the host's or a guest's, is held with no bar drawn, its connection kept across
    // pages (D759).
    return (
      <>
        {isHosting || isViewing ? (
          <ScreenCodeCatch resetKey="now-playing">
            <Suspense fallback={null}>
              <NowPlaying form={props.form} isBarDrawn={false} />
            </Suspense>
          </ScreenCodeCatch>
        ) : null}
        <SessionPanel />
      </>
    );
  }
  return (
    <>
      {isOn ? (
        <ScreenCodeCatch resetKey="now-playing">
          <Suspense fallback={idle}>
            <NowPlaying form={props.form} />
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
 * The session sheet while the tab's session panel is open (session-panel-open.ts): by the pill's
 * press, by a hand-over's (player-hand-over.tsx), or by an old address of the pages it replaced. Drawn beside the bar, not in it, so a
 * session started in it, which turns the idle bar to the playing one, keeps it where it stood.
 */
export function SessionPanel(): JSX.Element | null {
  const opened = useSessionSheetOpen();
  return opened === undefined ? null : (
    <LaterScreen resetKey="session-sheet">
      <SessionSheet
        section={opened.section}
        film={opened.film}
        takenOver={opened.takenOver}
        onClose={closeSessionPanel}
      />
    </LaterScreen>
  );
}
