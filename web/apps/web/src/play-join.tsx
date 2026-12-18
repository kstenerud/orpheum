// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason } from "@orpheum/sdk";
import { useCallback, useMemo, useRef, useState, type JSX } from "react";

import { secretFromHash } from "./accounts.ts";
import { browserStorage, tabStorage } from "./browser-storage.ts";
import { LinkGuestContext, type LinkGuest } from "./play-guest.ts";
import { Play } from "./play.tsx";
import { useRoute, useServices, useToken } from "./services.ts";
import { groupPlaysOf, type GroupPlays } from "./together-group-plays.ts";
import { JoinForm } from "./together-join.tsx";
import { useMembership } from "./together-membership.ts";
import { useGoneFromUnder, useSessionEnd, type SessionEndWays } from "./together-session-end.ts";
import { forgetEndedHere, keepMembership, type Membership } from "./together-storage.ts";
import { useKeptVideo, useViewerVoiceDevices, type KeptVideo } from "./together-tap.ts";
import {
  useGoesToTheGroupsFilm,
  useJoinedLinkLeavesTheAddress,
  usePastedLinks,
} from "./together-viewer-address.ts";
import { NoSessionHere, SessionOver } from "./together-viewer-outside.tsx";
import { GroupFilmPage } from "./play-group.tsx";
import { GuestSessionHolder } from "./together-voice.tsx";
import { useHeldGuestSession } from "./together-voice-hold.ts";
import { AsksWhatPlays } from "./together-what-plays.tsx";

/**
 * A Watch Together guest's way to the Play page of their group's film (D246 §3, §5, §6; D740's slice
 * 8), for someone who need not be signed in: they join by their link with a name everyone sees,
 * asked nothing of how their device makes sound (D336 §4), and are taken to the Play page of the
 * film the group plays (ToTheGroupsFilm), or wait here, black, while it plays none. The link's secret
 * is after #, and leaves the address once used. A guest by link alone, signed in to nothing, has this
 * page around their Play page too (the app's RoutedApp), bare, with the app's shell nowhere (D372
 * §10): it holds their session, their kept video and their end across the films the group plays.
 */
export function GuestsWayIn(): JSX.Element {
  const { navigation } = useServices();
  const token = useToken();
  const [secret, setSecret] = useState(() => secretFromHash(navigation.fragment()));
  const kept = useMembership(browserStorage, "viewer");
  // The membership this browser keeps, unless a link other than the one it joined by was opened:
  // the same link opened again comes back as the same member (D267 §1).
  const membership = secret === undefined || kept?.link === secret ? kept : undefined;
  const isSignedIn = token !== undefined;
  const { endReason, endWords, over } = useSessionEnd(isSignedIn, secret);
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
    return <SessionOver reason={endReason} words={endWords} onAgain={over.again} />;
  }
  if (membership === undefined) {
    if (secret === undefined) {
      return <NoSessionHere isSignedIn={isSignedIn} asked={sessionsAsked} />;
    }
    return (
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
    );
  }
  if (isSignedIn) {
    // A signed-in guest's film plays on its Play page in the shell (D384 §2, D372 §9).
    return <ToTheGroupsFilm membership={membership} />;
  }
  return (
    <GuestSessionHolder devices={devices}>
      <LinkGuestContext value={linkGuest}>
        <LinkGuestsPage membership={membership} />
      </LinkGuestContext>
    </GuestSessionHolder>
  );
}

/**
 * What the Play page of a guest by link's film has of the page around it (LinkGuest): ended there,
 * the address comes back to this page's (/together) first, so the page that says why is this one,
 * the app keeping it as the membership is forgotten.
 */
function useHeldLinkGuest(
  kept: KeptVideo,
  hasJoinedHere: boolean,
  over: SessionEndWays,
): LinkGuest {
  const { navigation } = useServices();
  const { end } = over;
  const onOver = useCallback(
    (reason: TogetherEndReason) => {
      if (navigation.route().screen !== "together") {
        navigation.replace({ screen: "together" });
      }
      end(reason);
    },
    [navigation, end],
  );
  const actionSeqCameRef = useRef<number | undefined>(undefined);
  const actionSeqAsCame = useCallback((seq: number) => (actionSeqCameRef.current ??= seq), []);
  return useMemo(
    () => ({ kept, hasJoinedHere, onOver, actionSeqAsCame }),
    [kept, hasJoinedHere, onOver, actionSeqAsCame],
  );
}

/**
 * A guest by link's page as the address says: the Play page of a film (/play/<id>), the group's
 * played there (WhoseFilm), or this one (/together), the session's page at once, its Tap to continue
 * asked as it connects, which moves to the Play page of the group's film as the session says one
 * plays (GroupFilmPage), the session held across the move (GuestSessionHolder).
 */
function LinkGuestsPage(props: { readonly membership: Membership }): JSX.Element {
  const route = useRoute();
  if (route.screen === "play") {
    // One page across the films the group plays, as their page was: it follows the group to the
    // next in place, its player and dialogs going on, the address following it (GroupFilmPage).
    return <Play fileId={route.fileId} start={route.start} />;
  }
  return <GroupFilmPage membership={props.membership} />;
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
