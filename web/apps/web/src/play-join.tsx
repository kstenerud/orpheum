// SPDX-License-Identifier: MPL-2.0

import { useCallback, useState, type JSX, type ReactNode } from "react";
import type { BrowserVoiceDevices } from "@orpheum/sdk-web";

import { secretFromHash } from "./accounts.ts";
import { browserStorage, tabStorage } from "./browser-storage.ts";
import { LinkGuestContext, type LinkGuest } from "./play-guest.ts";
import { useHeldLinkGuest } from "./play-join-guest.ts";
import { WithKeptPage } from "./kept-page.tsx";
import { Play } from "./play.tsx";
import type { Route } from "./router.ts";
import { useRoute, useServices } from "./services.ts";
import { useWhoIsHere } from "./who-is-here.ts";
import type { LinkGuestsFrame } from "./app-shell.tsx";
import { groupPlaysOf, type GroupPlays } from "./together-group-plays.ts";
import { JoinForm } from "./together-join.tsx";
import { useTakeBack } from "./together-joining.ts";
import { useMembership } from "./together-membership.ts";
import { useGoneFromUnder, useSessionEnd, type SessionEnd } from "./together-session-end.ts";
import { forgetEndedHere, keepMembership, type Membership } from "./together-storage.ts";
import { useKeptVideo, useViewerVoiceDevices } from "./together-tap.ts";
import {
  useGoesToTheGroupsFilm,
  useJoinedLinkLeavesTheAddress,
  usePastedLinks,
} from "./together-viewer-address.ts";
import { NoSessionHere, SessionOver } from "./together-viewer-outside.tsx";
import { GroupFilmPage } from "./play-group.tsx";
import { LinkGuestsCastHolder } from "./together-guest-cast.tsx";
import { GuestHeld } from "./together-guest-held.tsx";
import { GuestSessionHolder } from "./together-voice.tsx";
import { useHeldGuestSession } from "./together-voice-hold.ts";
import { AsksWhatPlays } from "./together-what-plays.tsx";

/**
 * A Watch Together guest's way to the Play page of their group's film (D246 §3, §5, §6; D740's slice
 * 8), for someone who need not be signed in: they join by their link with a name everyone sees,
 * asked nothing of how their device makes sound (D336 §4), and are taken to the Play page of the
 * film the group plays (ToTheGroupsFilm), or wait here, black, while it plays none. The link's secret
 * is after #, and leaves the address once used. A guest by link alone, signed in to nothing, has this
 * page around their Play page too (the app's RoutedApp), in the frame the app hands it (its
 * linkGuestsFrame, D816, handed in so the shell and its notice stay out of this page's chunk): it holds their
 * session, their kept video and their end across the films the group plays.
 */
export function GuestsWayIn(props: { readonly frame: LinkGuestsFrame }): JSX.Element {
  const { navigation } = useServices();
  const [secret, setSecret] = useState(() => secretFromHash(navigation.fragment()));
  const kept = useMembership(browserStorage, "viewer");
  // The membership this browser keeps, unless a link other than the one it joined by was opened:
  // the same link opened again comes back as the same member (D267 §1).
  const membership = secret === undefined || kept?.link === secret ? kept : undefined;
  const isSignedIn = useWhoIsHere() === "signedIn";
  const sessionEnd = useSessionEnd(isSignedIn, secret);
  const { endReason, over } = sessionEnd;
  // Made before the Join, so its tap, and any tap after, lets the film and the voices play with
  // sound: one tap gives a guest both, whichever starts first (the owner, 2026-10-13).
  const keptVideo = useKeptVideo();
  const [hasJoinedHere, setHasJoinedHere] = useState(false);
  const devices = useViewerVoiceDevices();
  const hasMembership = membership !== undefined;
  const sessionsAsked = useGoneFromUnder({ isSignedIn, secret, hasMembership, over });
  // Come back by the link already joined by: it leaves the address, as at the join.
  useJoinedLinkLeavesTheAddress(membership, secret);
  usePastedLinks(setSecret, over.again);
  const linkGuest = useHeldLinkGuest(keptVideo, hasJoinedHere, over);
  if (endReason !== undefined) {
    return (
      <FramedUnless isSignedIn={isSignedIn} frame={props.frame}>
        <EndedHere reason={endReason} end={sessionEnd} />
      </FramedUnless>
    );
  }
  if (membership === undefined) {
    if (secret === undefined) {
      return (
        <FramedUnless isSignedIn={isSignedIn} frame={props.frame}>
          <NoSessionHere isSignedIn={isSignedIn} asked={sessionsAsked} />
        </FramedUnless>
      );
    }
    // The join is a page of its own (credentials-form.tsx), its own main landmark, in no frame: the
    // tab's notice, the frame's, beside it as in the shell (D758).
    return (
      <>
        <JoinForm
          secret={secret}
          heldCredential={kept?.credential}
          onSubmitted={() => {
            setHasJoinedHere(true);
            // The Join's tap, however the browser submitted it: an iPhone's guest who had just joined
            // was asked to Tap to continue (the owner's test, 2026-10-13).
            keptVideo.tapped();
            devices.prepareToHear();
          }}
          onJoined={(joined) => {
            // Kept with its link in this browser: closing the page does not lose it (D267 §1).
            keepMembership(browserStorage(), "viewer", { ...joined, link: secret });
            forgetEndedHere(tabStorage());
            // The secret is spent: it stays in neither the address nor the history (D243 §3).
            navigation.replace({ screen: "together" });
            setSecret(undefined);
          }}
        />
        {isSignedIn ? null : <props.frame.notice />}
      </>
    );
  }
  if (isSignedIn) {
    // A signed-in guest's film plays on its Play page in the shell (D384 §2, D372 §9).
    return <ToTheGroupsFilm membership={membership} />;
  }
  return <LinkGuestsSession {...{ linkGuest, devices, membership }} frame={props.frame} />;
}

/**
 * A guest by link's session around their page in their frame (the app's linkGuestsFrame), its bar under the
 * session and its cast, so the bar's sheet works them as a signed-in guest's does: who is here, voice,
 * volume, Leave and Playing on (D752 §4).
 */
function LinkGuestsSession(props: {
  readonly linkGuest: LinkGuest;
  readonly devices: BrowserVoiceDevices;
  readonly membership: Membership;
  readonly frame: LinkGuestsFrame;
}): JSX.Element {
  const Shell = props.frame.shell;
  return (
    <LinkGuestContext value={props.linkGuest}>
      <GuestSessionHolder devices={props.devices}>
        <LinkGuestsCastHolder membership={props.membership}>
          <Shell>
            <GuestHeld>
              <LinkGuestsPage membership={props.membership} />
            </GuestHeld>
          </Shell>
        </LinkGuestsCastHolder>
      </GuestSessionHolder>
    </LinkGuestContext>
  );
}

/**
 * The session's end, for reason, as the page shows it, with Take back where the guest's place moved
 * to another device by its link (D867 §12).
 */
function EndedHere(props: {
  readonly reason: NonNullable<SessionEnd["endReason"]>;
  readonly end: SessionEnd;
}): JSX.Element {
  const { endWords, ended, movedLink, over } = props.end;
  const takeBack = useTakeBack(movedLink, over.again);
  return (
    <SessionOver
      reason={props.reason}
      words={endWords}
      ended={ended}
      takeBack={takeBack}
      onAgain={over.again}
    />
  );
}

/**
 * The page, in a guest by link's frame (the app's linkGuestsFrame); a signed-in guest's is in the
 * shell already (D372 §9).
 */
function FramedUnless(props: {
  readonly isSignedIn: boolean;
  readonly frame: LinkGuestsFrame;
  readonly children: ReactNode;
}): ReactNode {
  const Shell = props.frame.shell;
  return props.isSignedIn ? props.children : <Shell>{props.children}</Shell>;
}

/**
 * A guest by link's page as the address says: the Play page of a film (/play/<id>), the group's
 * played there (WhoseFilm), in the Play page's slot as everyone's (WithKeptPage), so it fills the
 * space above the bar as theirs does (D816); or this one (/together), the session's page at once, its
 * Tap to continue asked as it connects, which moves to the Play page of the group's film as the
 * session says one plays (GroupFilmPage), the session held across the move (GuestSessionHolder).
 */
function LinkGuestsPage(props: { readonly membership: Membership }): JSX.Element {
  const { membership } = props;
  const screenOf = useCallback(
    (route: Route) =>
      // One page across the films the group plays, as their page was: it follows the group to the
      // next in place, its player and dialogs going on, the address following it (GroupFilmPage).
      route.screen === "play" ? (
        <Play fileId={route.fileId} start={route.start} />
      ) : (
        <GroupFilmPage membership={membership} />
      ),
    [membership],
  );
  return <WithKeptPage route={useRoute()} screenOf={screenOf} />;
}

/**
 * A guest's way into their session, where their join lands and their page's address (/together)
 * leads: the Play page of the group's film in its place, at once where the group plays one (D384 §2);
 * else this page, waiting for the host to start one (GroupFilmPage), which moves to its Play page as
 * one starts. No dialog opens: Watch Together's opens from the tray's sign alone (the owner,
 * 2026-10-30: a guest who joined saw the dialog over home, "Nothing is playing", no video).
 */
function ToTheGroupsFilm(props: { readonly membership: Membership }): JSX.Element | null {
  // Known at once where the session is held already, as from the Play page of a film it stopped.
  const held = useHeldGuestSession(props.membership);
  const [plays, setPlays] = useState<GroupPlays | undefined>(() => groupPlaysOf(held?.snapshot));
  // The first answer holds: the session's own later news is the group film page's to follow.
  const answered = useCallback((first: GroupPlays) => {
    setPlays((now) => now ?? first);
  }, []);
  const fileId = plays?.kind === "film" ? plays.fileId : 0;
  useGoesToTheGroupsFilm(fileId);
  if (plays?.kind === "nothing") {
    return <GroupFilmPage membership={props.membership} />;
  }
  // Asked still while the film's Play page comes, so the session it holds goes on there.
  return plays?.kind === "over" ? null : (
    <AsksWhatPlays membership={props.membership} onAnswered={answered} />
  );
}
