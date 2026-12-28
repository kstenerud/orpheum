// SPDX-License-Identifier: MPL-2.0

import "./session-sheet.css";
import "./now-playing-words.ts";
import "./take-over-words.ts";

import { use, useId, type JSX, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { PlayingOn } from "./cast-dialog.tsx";
import type { CastFilm } from "./cast.ts";
import { LocalDeviceDetails } from "./local-device-details.tsx";
import { LocalDevicesList } from "./local-devices-list.tsx";
import { useLocalDevicesShown } from "./local-devices-sheet.ts";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { useMyPlaying, type DevicePlaying } from "./my-playing.ts";
import { LinkGuestsCastContext } from "./play-guest.ts";
import { useRoute } from "./services.ts";
import type { SessionSheetOpen, SessionSheetSection } from "./session-panel-open.ts";
import { useFocusesTheSection } from "./session-sheet-focus.ts";
import { TakenOverDialog } from "./taken-over-dialog.tsx";
import { InviteInline } from "./together-invite.tsx";
import { useInviteShown } from "./together-inviting.ts";
import { WatchingWith } from "./together-watching-with.tsx";
import { MeContext } from "./signed-in-me.ts";

/**
 * The session sheet (D752 §4): one sheet for the devices to play on and who watches with this person,
 * from the screen's right edge on a computer and its bottom on a phone, opened by the bar's chips at
 * their section, whose heading takes the focus; closing it leaves the page as it was. For a person
 * signed in, its first section is Local devices (D875; local-devices-list.tsx), a row's details
 * standing in the sheet's place until Back (local-device-details.tsx); opened on a device whose film
 * another took over, the sheet is the dialog saying so (D872 §5). For a guest by link, or someone
 * signed in to nothing, it is Playing on (cast-dialog.tsx). Watching with is Watch Together's one
 * place (together-watching-with.tsx). Invite is drawn in Watching with's place, the sheet staying
 * open, until Cancel or Done brings Watching with back (together-invite.tsx).
 */
export function SessionSheet(props: {
  readonly section: SessionSheetSection;
  readonly film?: CastFilm | undefined;
  readonly takenOver?: SessionSheetOpen["takenOver"];
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const isSignedIn = use(MeContext) !== undefined;
  const linkGuests = use(LinkGuestsCastContext);
  if (isSignedIn && props.takenOver !== undefined) {
    return <TakenOver takenOver={props.takenOver} onClose={props.onClose} />;
  }
  if (isSignedIn && linkGuests === undefined) {
    return <PersonsSheet {...props} />;
  }
  return (
    <Sheet
      section={props.section}
      heading={t("nowPlaying.sheet.playingOn")}
      onClose={props.onClose}
    >
      <PlayingOn onClose={props.onClose} />
    </Sheet>
  );
}

/** The taken-over dialog, with what the device that took it over plays (D872 §5). */
function TakenOver(props: {
  readonly takenOver: NonNullable<SessionSheetOpen["takenOver"]>;
  readonly onClose: () => void;
}): JSX.Element {
  const [playing] = useMyPlaying();
  const listed: readonly DevicePlaying[] = playing.state === "loaded" ? playing.value : [];
  const { takenOver } = props;
  const taken = listed.find((each) => each.sessionId === takenOver.sessionId && !each.isThisDevice);
  return (
    <TakenOverDialog deviceName={takenOver.deviceName} taken={taken} onClose={props.onClose} />
  );
}

/**
 * The sheet for a person signed in: Local devices, or the details of the row picked in the sheet's
 * place (D875 §2). Over a film's page, a Chromecast picked closes the sheet, the page saying the
 * connect with its Cancel (D570 §2).
 */
function PersonsSheet(props: {
  readonly section: SessionSheetSection;
  readonly film?: CastFilm | undefined;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const route = useRoute();
  const shown = useLocalDevicesShown(
    () => props.film,
    route.screen === "play" ? props.onClose : undefined,
  );
  if (shown.picked !== undefined) {
    return <LocalDeviceDetails row={shown.picked} shown={shown} onClose={props.onClose} />;
  }
  return (
    <Sheet section={props.section} heading={t("localDevices.heading")} onClose={props.onClose}>
      <LocalDevicesList shown={shown} onAirPlayPressed={props.onClose} />
    </Sheet>
  );
}

/** The sheet: its devices' section under heading, holding children, then Watching with. */
function Sheet(props: {
  readonly section: SessionSheetSection;
  readonly heading: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}): JSX.Element {
  const { t } = useTranslation();
  const playingOnId = useId();
  const watchingWithId = useId();
  // The sheet opens at Watching with's section, never straight onto the invite: Invite is one of the
  // section's buttons.
  const inviteShown = useInviteShown();
  const { playingOnRef, watchingWithRef } = useFocusesTheSection(
    props.section,
    inviteShown.isShown,
  );
  return (
    <ModalDialog
      label={t("nowPlaying.sheet.label")}
      isSheet
      onClose={props.onClose}
      footer={<DialogClose onClose={props.onClose} />}
    >
      <section className="session-sheet__section" aria-labelledby={playingOnId}>
        <h2 id={playingOnId} ref={playingOnRef} tabIndex={-1}>
          {props.heading}
        </h2>
        {props.children}
      </section>
      <section className="session-sheet__section" aria-labelledby={watchingWithId}>
        <h2 id={watchingWithId} ref={watchingWithRef} tabIndex={-1}>
          {t("nowPlaying.sheet.watchingWith")}
        </h2>
        {inviteShown.isShown ? (
          <InviteInline onMaking={inviteShown.show} onDone={inviteShown.hide} />
        ) : (
          // Who watches, not what: the bar holds the film and Local devices the cast (R20, R23).
          <WatchingWith onClose={props.onClose} onInvite={inviteShown.show} />
        )}
      </section>
    </ModalDialog>
  );
}
