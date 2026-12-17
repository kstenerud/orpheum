// SPDX-License-Identifier: MPL-2.0

import type { CastSending, CastToReceive } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useRef, useState, type JSX, type Ref } from "react";
import { useTranslation } from "react-i18next";

import { useIsOnAirPlay } from "./airplay-here.ts";
import { IconButton } from "./icon-button.tsx";
import { CastIcon } from "./icons.tsx";
import {
  useEndsTheCastSessionWithItsCast,
  useEndsTheConnectingOnceTaken,
  useRejoinsTheCastSessionOfItsCast,
} from "./google-cast.ts";
import {
  useClosesThePanelAsThePageMoves,
  useLoadsStartDialogsAhead,
} from "./session-panel-open.ts";
import { CastDialog, preloadStartDialogs } from "./start-dialog-code.tsx";
import { GrownFromOpener } from "./popover.tsx";
import { LaterScreen } from "./screen-load.tsx";
import { signMark } from "./sign-mark.tsx";
import { useLive } from "./page-live.ts";

/**
 * What a cast needs of every page with navigation, and nothing drawn: what a Google Cast device's
 * cast needs kept, the session's panel closed as the page moves, and the code of the dialogs a title's
 * starts open loaded ahead of a press. The status tray that kept them is gone (D722): its starts left for a
 * title's page and the player (D722 §6), what is on for the bar along the bottom (D722 §7,
 * now-playing.tsx), and the admin's warning for the navigation's Attention (D722 §8).
 */
export function CastsKeptOnEveryPage(): null {
  useEndsTheCastSessionWithItsCast(); // a Google Cast device's, its Cast menu closed once it took it
  useEndsTheConnectingOnceTaken(); // a Google Cast device's connect, its cast's page taking over
  useRejoinsTheCastSessionOfItsCast(); // Chrome's own Stop ends it again, the page loaded again or resumed
  useClosesThePanelAsThePageMoves();
  useLoadsStartDialogsAhead(preloadStartDialogs);
  return null;
}

/**
 * Cast's sign over the playing film, at the end of the player's top row (D422): the
 * film fills the window and hides the page, the navigation with it (D418 §1), so a cast is started from
 * here. Its dialog is drawn inside the player, where the hidden page's would not show; while it is
 * open, onOpenChange holds the overlay shown and gives the dialog its presses, as the menus do.
 */
export function CastSignOverTheFilm(props: {
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element {
  const { sending, receiving } = useLive();
  const [isOpen, setIsOpen] = useState(false);
  const openerRef = useRef<HTMLDivElement>(null);
  const { onOpenChange } = props;
  const openOrClose = (isNowOpen: boolean): void => {
    setIsOpen(isNowOpen);
    onOpenChange(isNowOpen);
  };
  return (
    <span className="player-overlay__cast">
      <CastSignButton
        openerRef={openerRef}
        sending={sending}
        receiving={receiving}
        isOverVideo
        onOpen={() => {
          openOrClose(true);
        }}
      />
      {isOpen ? (
        <GrownFromOpener openerRef={openerRef} tab={<CastIcon />}>
          <CastDialogLoaded
            onClose={() => {
              openOrClose(false);
            }}
          />
        </GrownFromOpener>
      ) : null}
    </span>
  );
}

/** Cast's sign over the film, as the signed-in app gives it to the overlay (CastSignOverTheFilmContext). */
export function castSignOverTheFilm(onOpenChange: (isOpen: boolean) => void): JSX.Element {
  return <CastSignOverTheFilm onOpenChange={onOpenChange} />;
}

/**
 * Cast's sign itself: Cast to a device, or, blue, what plays on which device while this one casts, or
 * which device casts to this one while it receives (a device that does both says what it casts); blue
 * too while this tab's film plays on AirPlay, saying so (D523 §6).
 */
function CastSignButton(props: {
  /** The button, which the dialog over the film grows out of (GrownFromContext). */
  readonly openerRef?: Ref<HTMLDivElement> | undefined;
  readonly sending: CastSending | undefined;
  readonly receiving: CastToReceive | undefined;
  readonly isOverVideo: boolean;
  readonly onOpen: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { openerRef, sending, receiving, isOverVideo, onOpen } = props;
  const { isSendingToldNow, isConnected } = useLive();
  // What it shows of a cast sent is vouched for once the server says it on the connection up now
  // (isSendingToldNow); of one received, while the connection is up, which would hear its end.
  const isVouched = sending === undefined ? isConnected : isSendingToldNow;
  const { label, mark } = castSignLook(t, { sending, receiving, isVouched }, useIsOnAirPlay());
  return (
    <IconButton
      ref={openerRef}
      label={label}
      icon={<CastIcon />}
      mark={mark}
      isOverVideo={isOverVideo}
      onClick={onOpen}
    />
  );
}

/** A cast Cast's sign shows, and whether the live connection vouches for it now. */
interface ShownCast {
  readonly sending: CastSending | undefined;
  readonly receiving: CastToReceive | undefined;
  readonly isVouched: boolean;
}

/**
 * Cast's sign's name and mark: on AirPlay, saying so, blue; a cast sent or received, naming it, blue,
 * or, where the live connection does not vouch for it now (down, or not yet told again), drawn faint
 * and named as last heard, the cast perhaps over meanwhile (VQ477); with none, Cast to a device.
 */
function castSignLook(
  t: TFunction,
  shown: ShownCast,
  isOnAirPlay: boolean,
): { readonly label: string; readonly mark: "running" | "asLastHeard" | undefined } {
  if (isOnAirPlay) {
    return { label: t("status.onAirPlay"), mark: "running" };
  }
  const { sending, receiving, isVouched } = shown;
  const label = castSignLabel(t, sending, receiving);
  const isOn = sending !== undefined || receiving !== undefined;
  if (isOn && !isVouched) {
    return { label: t("status.castAsLastHeard", { said: label }), mark: "asLastHeard" };
  }
  return { label, mark: signMark(isOn) };
}

/** What Cast's sign says: what this device casts, else which device casts to it, else Cast to a device. */
function castSignLabel(
  t: TFunction,
  sending: CastSending | undefined,
  receiving: CastToReceive | undefined,
): string {
  if (sending !== undefined) {
    return t(sending.fileId === 0 ? "status.castingReady" : "status.castingFilm", {
      name: sending.receiverName,
      film: sending.itemName,
    });
  }
  if (receiving === undefined) {
    return t("status.cast");
  }
  return receiving.fromDeviceName === ""
    ? t("status.castFromAnother")
    : t("status.castFrom", { name: receiving.fromDeviceName });
}

/** Cast's dialog, its code loaded apart (start-dialog-code.tsx). */
function CastDialogLoaded(props: { readonly onClose: () => void }): JSX.Element {
  return (
    <LaterScreen resetKey="cast-dialog">
      <CastDialog onClose={props.onClose} />
    </LaterScreen>
  );
}
