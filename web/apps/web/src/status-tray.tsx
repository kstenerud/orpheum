// SPDX-License-Identifier: MPL-2.0

import "./status-tray.css";

import type { CastSending, CastToReceive } from "@orpheum/sdk";
import type { TFunction } from "i18next";
import { useRef, useState, type JSX, type Ref } from "react";
import { useTranslation } from "react-i18next";

import { useIsOnAirPlay } from "./airplay-here.ts";
import { IconButton } from "./icon-button.tsx";
import { CastIcon, WarningIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { hasCopyWarning } from "./copy-warning.ts";
import {
  useEndsTheCastSessionWithItsCast,
  useEndsTheConnectingOnceTaken,
  useRejoinsTheCastSessionOfItsCast,
} from "./google-cast.ts";
import { useNeedsAttention } from "./needs-attention-read.ts";
import { isAnythingNeeded } from "./attention-pages.ts";
import { useShellPart } from "./shell-read.ts";
import { useClosesTheCardAsThePageMoves, useLoadsStartDialogsAhead } from "./session-card-open.ts";
import { CastDialog, preloadTrayDialogs } from "./tray-dialog-code.tsx";
import { GrownFromOpener } from "./popover.tsx";
import { LaterScreen } from "./screen-load.tsx";
import { signMark } from "./sign-mark.tsx";
import { useLive } from "./page-live.ts";

/**
 * The status tray, on every page with navigation. For an admin, the warning sign leads to what needs
 * them, when anything does; it alone is yellow (D278). The starts of a cast and of Watch Together
 * left it for a title's page and the player (D722 §6), and what is on for the bar along the bottom
 * (D722 §7, now-playing.tsx); it still keeps what a Google Cast device's cast needs of every page,
 * and loads the code of the dialogs those starts open ahead of a press.
 */
export function StatusTray(props: { readonly isAdmin: boolean }): JSX.Element {
  const { t } = useTranslation();
  useEndsTheCastSessionWithItsCast(); // a Google Cast device's, its Cast menu closed once it took it
  useEndsTheConnectingOnceTaken(); // a Google Cast device's connect, its cast's page taking over
  useRejoinsTheCastSessionOfItsCast(); // Chrome's own Stop ends it again, the page loaded again or resumed
  useClosesTheCardAsThePageMoves();
  useLoadsStartDialogsAhead(preloadTrayDialogs);
  return (
    <section className="status-tray icon-tray" aria-label={t("status.tray")}>
      {props.isAdmin ? <NeedsAttentionSign /> : null}
    </section>
  );
}

/**
 * Cast's sign over the playing film, at the end of the player's top row (D422): the
 * film fills the window and hides the page, the tray with it (D418 §1), so a cast is started from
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

/** Cast's dialog, its code loaded apart (tray-dialog-code.tsx). */
function CastDialogLoaded(props: { readonly onClose: () => void }): JSX.Element {
  return (
    <LaterScreen resetKey="cast-dialog">
      <CastDialog onClose={props.onClose} />
    </LaterScreen>
  );
}

/**
 * For an admin, the warning sign when anything needs them, leading to the page that lists it: the
 * shell's read says it first (D476). Failures of unknown cause piling up light it too, with no banner
 * of their own (D517 §2).
 */
function NeedsAttentionSign(): JSX.Element | null {
  const [counts] = useNeedsAttention({
    given: useShellPart((shell) => shell.needsAttention),
  });
  if (counts.state !== "loaded") {
    return null;
  }
  // Said by page (D538 §12), the sign counts from the pages; a server before them, from its counts.
  if (counts.value.pages !== undefined) {
    return isAnythingNeeded(counts.value.pages) ? <NeedsAttentionLink /> : null;
  }
  const {
    rootCount,
    diskCount,
    waitingRootCount,
    unreadCount,
    matchCount,
    seriesReadWronglyCount,
    filmsWithoutSoundCount,
    rescansGivenUp,
    unknownFailureAlertCount,
  } = counts.value;
  if (
    rootCount +
      diskCount +
      waitingRootCount +
      unreadCount +
      matchCount +
      seriesReadWronglyCount +
      filmsWithoutSoundCount +
      (rescansGivenUp?.length ?? 0) +
      unknownFailureAlertCount ===
      0 &&
    !hasCopyWarning(counts.value)
  ) {
    return null;
  }
  return <NeedsAttentionLink />;
}

/** The warning sign itself, leading to the page that lists what needs the admin. */
function NeedsAttentionLink(): JSX.Element {
  const { t } = useTranslation();
  return (
    <Link
      to={{ screen: "needs-attention" }}
      className="icon-button status-tray__button status-tray__button--warning"
      label={t("status.needsAttention")}
    >
      <WarningIcon />
    </Link>
  );
}
