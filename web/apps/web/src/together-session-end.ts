// SPDX-License-Identifier: MPL-2.0

import { overReason, type TogetherEndReason } from "@orpheum/sdk/together";
import type { TFunction } from "i18next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { tabStorage, type StringStorage } from "./browser-storage.ts";
import type { Navigation } from "./navigation.ts";
import { reloadsForRefusedHello } from "./newer-client.ts";
import { homeTold, showNotice } from "./notice.ts";
import { useServices } from "./services.ts";
import { keepCastTakenFrom } from "./together-cast-back.ts";
import { haveBackMySessions, noteGuestPlaceTakenFrom } from "./together-mine.ts";
import { endedSessionOf, type EndedSession } from "./together-ended-session.ts";
import { noteHostedElsewhere, readSessionState, useHostedElsewhere } from "./session-store.ts";
import {
  forgetEndedHere,
  forgetMembership,
  keepHeldHere,
  endedHere,
  noteEndedHere,
  readMembership,
  type MovedAway,
} from "./together-storage.ts";
import { monotonicMs } from "./use-together.ts";
import { versionRefusalWords } from "./version-words.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

/** Why the page reloads, for the core's log, as the core refuses its Watch Together hello's version. */
const helloRefused = "the core refused its Watch Together hello for its protocol version";

/** How a guest's session ends for their page, and how it starts again (useSessionEnd). */
export interface SessionEndWays {
  readonly end: (reason: TogetherEndReason) => void;
  /** A signed-in guest's session gone without a word to this page: home, told so. */
  readonly goneFromUnder: () => void;
  readonly again: () => void;
}

/** Why the session is over for this viewer, if it is, and the ways it ends (useSessionEnd). */
export interface SessionEnd {
  readonly endReason: TogetherEndReason | undefined;
  readonly endWords: string | undefined;
  /** The session as its host ended it, for a guest by link alone, told so here (board 38). */
  readonly ended: EndedSession | undefined;
  /**
   * The place of a guest by link alone that moved to another device, which Take back takes back here
   * (D870); undefined for any other end.
   */
  readonly moved: MovedAway | undefined;
  readonly over: SessionEndWays;
}

/**
 * Why the session is over for this viewer, if it is, and how it ends and starts again: ended, the
 * membership is forgotten, but for a viewer sent away for the host's upload, who is still a member
 * and may come back (D286 §5). A signed-in guest who leaves stays on the page, told so (R25); one
 * whose session ends otherwise has the app to go back to: they are taken home, told why there, as a page that said only "You can close this page" stopped their app in
 * its tracks (the owner, 2026-10-29); a guest by link alone has nowhere else, and is told here, and
 * again on the page loaded again, unless a link is in its address. Refused for its hello's version,
 * the page reloads once, as an out-of-date page does (D675 §9), going home with no word where its
 * person has one, and is not over; where no reload mends it, it says why in endWords (D675 §10–11).
 * A guest whose place moved to another device keeps the membership it held, for Take back, signed
 * in or not (D870): by link alone in moved, until the page goes; signed in, in the notice at home.
 */
export function useSessionEnd(isSignedIn: boolean, secret: string | undefined): SessionEnd {
  const { t } = useTranslation();
  const { navigation, storage } = useServices();
  const [before] = useState(() => endedBefore(!isSignedIn && secret === undefined));
  const [endReason, setEndReason] = useState<TogetherEndReason | undefined>(before.reason);
  const [endWords, setEndWords] = useState<string | undefined>(undefined);
  const [endedAs, setEndedAs] = useState<EndedAs>(before.endedAs);
  const over = useMemo(() => {
    const endAsked = (reason: TogetherEndReason): void => {
      if (reason === "uploadFull") {
        setEndReason(reason);
        return;
      }
      if (reason === "versionMismatch") {
        endForVersion({ isSignedIn, navigation, t }, (words) => {
          setEndWords(words);
          setEndReason(reason);
        });
        return;
      }
      if (reason === "unknownKey") {
        // A bug in its hello, which no reload mends, reported already (D675 §10, §12).
        if (isSignedIn) {
          homeTold(navigation, t("together.overNotice.unknownKey"));
          return;
        }
        setEndReason(reason);
        return;
      }
      // Read before the membership goes: who ended it, and how far the group watched (board 38),
      // and the membership of a place moved away, for Take back (D870).
      const ended = reason === "hostEnded" ? endedHereOf(storage) : undefined;
      const moved = movedAwayOf(storage, reason);
      notedIfTakenFrom(storage, isSignedIn, reason);
      forgetMembership(storage, "viewer");
      if (isSignedIn && reason === "left") {
        showNotice(t("together.overNotice.left")); // the page stays: their own leaving (R25)
        return;
      }
      if (isSignedIn) {
        homeTold(navigation, t(`together.overNotice.${overReason(reason)}`), { ended, moved });
        return;
      }
      noteEndedHere(tabStorage(), { reason, moved });
      setEndedAs({ ended, moved });
      setEndReason(reason);
    };
    return {
      end: endAsked,
      goneFromUnder: () => {
        homeTold(navigation, t("together.overNotice.notThere"));
      },
      again: () => {
        forgetEndedHere(tabStorage());
        setEndWords(undefined);
        setEndedAs(endedAsNothing);
        setEndReason(undefined);
      },
    };
  }, [isSignedIn, navigation, storage, t]);
  return { endReason, endWords, ...endedAs, over };
}

/** What a guest by link alone's end keeps of their session: who ended it, and the place moved away. */
type EndedAs = Pick<SessionEnd, "ended" | "moved">;

/** No session's end kept. */
const endedAsNothing: EndedAs = { ended: undefined, moved: undefined };

/**
 * A guest by link alone's session noted as ended in this tab, for their page mounted afresh after it,
 * as the Play page gives way to their own (VQ580, VQ581): why, said as it was, and the place that
 * moved away, for Take back; a reason the page says nothing of its own for, as gone.
 */
function endedBefore(isLinkGuest: boolean): {
  readonly reason: TogetherEndReason | undefined;
  readonly endedAs: EndedAs;
} {
  const noted = isLinkGuest ? endedHere(tabStorage()) : undefined;
  if (noted === undefined) {
    return { reason: undefined, endedAs: endedAsNothing };
  }
  return {
    reason: reasonsSaidAgain.find((each) => each === noted.reason) ?? "gone",
    endedAs: { ended: undefined, moved: noted.moved },
  };
}

/** The reasons a guest by link alone's page, mounted afresh after its end, says as they were. */
const reasonsSaidAgain: readonly TogetherEndReason[] = [
  "hostEnded",
  "idle",
  "ejected",
  "movedAway",
  "left",
];

/**
 * The membership this browser's guest held, the link they joined by and its locator, read as their
 * place moves away, which Take back presents (D870) and binds again (D871 §3).
 */
function movedAwayOf(storage: StringStorage, reason: TogetherEndReason): MovedAway | undefined {
  const kept = reason === "movedAway" ? readMembership(storage, "viewer") : undefined;
  if (kept === undefined) {
    return undefined;
  }
  const moved = { credential: kept.credential, link: kept.link };
  return kept.locator === undefined || kept.locator === ""
    ? moved
    : { ...moved, locator: kept.locator };
}

/**
 * Notes a signed-in guest's place, moved away from this device, as taken from here, so the seat's
 * screen says where it moved and offers it back (together-seat.tsx, D867 §14): read before the
 * membership is forgotten. Take back itself is offered by the notice at home, by the membership held
 * here, whoever holds the place now (D870).
 */
function notedIfTakenFrom(
  storage: StringStorage,
  isSignedIn: boolean,
  reason: TogetherEndReason,
): void {
  if (isSignedIn && reason === "movedAway") {
    noteGuestPlaceTakenFrom(storage);
  }
}

/** The session this browser's guest is in, read as its host ends it (EndedSession), where it is known. */
function endedHereOf(storage: StringStorage): EndedSession | undefined {
  const credential = readMembership(storage, "viewer")?.credential;
  return endedSessionOf(readSessionState(credential), monotonicMs());
}

/**
 * Answers a hello refused for its version. Not over: a reload comes back to the session, going home
 * first where the person has one; where none mends it, the page says why, at home where there is
 * one, and to a guest by link alone through endHere, with nowhere to go (D675 §9–11).
 */
function endForVersion(
  page: {
    readonly isSignedIn: boolean;
    readonly navigation: Navigation;
    readonly t: TFunction;
  },
  endHere: (words: string) => void,
): void {
  const { isSignedIn, navigation, t } = page;
  if (reloadsForRefusedHello(helloRefused)) {
    if (isSignedIn) {
      navigation.replace({ screen: "home" });
    }
    return;
  }
  void versionRefusalWords(t("together.couldNotConnect"), t).then((words) => {
    if (isSignedIn) {
      homeTold(navigation, words);
      return;
    }
    endHere(words);
  });
}

/** The sessions this tab's host is ending itself, whose end leaves the page, with no word (useHostsSessionOver). */
const endingHere = new Set<number>();

/**
 * Notes that this tab's host ends sessionId itself, as it asks the server to, or, isEnding false, that
 * the asking failed: its end then leaves this tab's page where it is, with no word, the host having
 * done it (R25).
 */
export function noteEndingHere(sessionId: number, isEnding: boolean): void {
  if (isEnding) {
    endingHere.add(sessionId);
  } else {
    endingHere.delete(sessionId);
  }
}

/**
 * What else is known of how a session the tab hosts ended for it: the device it moved to, by its name,
 * where the server told it; the film the host's page played, where its connection, welcomed once,
 * found the session gone as it connected again, which is a restart of the server all but always: the
 * host is told so, and offered the film again (D875 §15).
 */
export interface HostsEnd {
  readonly movedTo?: string | undefined;
  readonly lostFilm?: number | undefined;
}

/**
 * How the session this tab hosts ends for it, whatever ended it and whichever of the tab's
 * connections heard it first (D389 §1, the owner: "when a watch together session ends, ALL
 * associated devices go back home (including the host)"): its membership forgotten, and the page
 * home, its film played on alone no more, told why there; ended by this tab (noteEndingHere), the
 * page stays and says nothing, the host's own ending moving no page (R25, amending D389 §1).
 * Moved to another device of theirs, movedTo by its name where the server told it, the page stays
 * (staysAsTheSessionMoves). Once: a session that is no longer this tab's to host is left as it is.
 */
export function useHostsSessionOver(): (
  sessionId: number,
  reason: TogetherEndReason,
  about?: HostsEnd,
) => void {
  const { t } = useTranslation();
  const { navigation, storage } = useServices();
  return useCallback(
    (sessionId: number, reason: TogetherEndReason, about: HostsEnd = {}) => {
      const hosted = readMembership(tabStorage(), "host");
      if (hosted?.sessionId !== sessionId) {
        return;
      }
      if (reason === "versionMismatch") {
        // Not over: a reload comes back to the session, or, where none mends it, the page says why
        // (D675 §9–10).
        if (reloadsForRefusedHello(helloRefused)) {
          navigation.replace({ screen: "home" });
          return;
        }
        void versionRefusalWords(t("together.couldNotConnect"), t).then((words) => {
          homeTold(navigation, words);
        });
        return;
      }
      if (reason === "unknownKey") {
        homeTold(navigation, t(hostsOverNotice(reason))); // a bug in its hello (D675 §10, §12)
        return;
      }
      forgetMembership(tabStorage(), "host");
      if (reason === "movedAway") {
        keepHeldHere(storage, hosted); // moved back here, bound again (D871 §2)
        staysAsTheSessionMoves(t, sessionId, about.movedTo);
        return;
      }
      if (endingHere.delete(sessionId)) {
        return; // ended here: the page stays, the film playing on here alone (R25)
      }
      homeToldOfEnd(navigation, t, { reason, lostFilm: about.lostFilm });
    },
    [navigation, storage, t],
  );
}

/**
 * The page stays where it is as the session it hosted moves to another device of the person's,
 * movedTo, rather than going home (D740 §4, amending D442 §2): noted as hosted there, so Watch
 * Together offers Host from here and not a start, which would end it, and told where it is hosted now;
 * the cast the move ends here kept for Take back to bring back (D867 §14).
 */
function staysAsTheSessionMoves(
  t: TFunction,
  sessionId: number,
  movedTo: string | undefined,
): void {
  const deviceName = movedTo === "" ? undefined : movedTo;
  keepCastTakenFrom(sessionId);
  noteHostedElsewhere({ sessionId, deviceName, isTakenFrom: true });
  showNotice(
    deviceName === undefined
      ? t("together.overNotice.movedElsewhere")
      : t("together.overNotice.nowHostingOn", { device: deviceName }),
  );
}

/**
 * Takes the host home, told of their session's end, which they did not make on this tab: a session
 * gone with the film lostFilm on, lost at a restart, offers the film again (D875 §15).
 */
function homeToldOfEnd(
  navigation: Pick<Navigation, "replace" | "whenNoneHeld">,
  t: TFunction,
  end: { readonly reason: TogetherEndReason; readonly lostFilm: number | undefined },
): void {
  if (end.reason === "gone" && end.lostFilm !== undefined) {
    homeTold(navigation, t("together.overNotice.restarted"), { play: end.lostFilm });
    return;
  }
  homeTold(navigation, t(hostsOverNotice(end.reason)));
}

/** What the host is told at home of their session's end, which they did not make on this tab. */
function hostsOverNotice(reason: TogetherEndReason): string {
  if (reason === "hostEnded") {
    return "together.overNotice.endedElsewhere"; // on another of their devices, or one started there
  }
  if (reason === "unknownKey") {
    return "together.overNotice.unknownKey"; // a bug in this page's hello, reported (D675 §10)
  }

  return reason === "idle" ? "together.overNotice.idle" : "together.overNotice.gone";
}

/** What asking the server for the person's sessions came to, where it failed: why, and asking again. */
export interface SessionsAsked {
  readonly failure: unknown;
  readonly askAgain: () => void;
}

/**
 * Has back, signed in with no link in the address, a session joined on another device (D267 §2);
 * then, with no session here, the one they were in is gone, lost with a restart of the server or
 * ended while their page was away, and ends as one that ended does. It said "This address has no
 * invitation in it" (the owner's Mac, staging, 2026-10-29). Only an answer says the session is gone:
 * a failed ask is said, with a way to ask again, as it took the guest home saying the session was no
 * longer there while it went on (principles §28). What the ask came to, where it failed.
 */
export function useGoneFromUnder(page: {
  readonly isSignedIn: boolean;
  readonly secret: string | undefined;
  readonly hasMembership: boolean;
  readonly over: SessionEndWays;
}): SessionsAsked | undefined {
  const { api, navigation } = useServices();
  const shouldAsk = page.isSignedIn && page.secret === undefined;
  const [hasAsked, setHasAsked] = useState(false);
  const [failure, setFailure] = useState<{ readonly cause: unknown } | undefined>(undefined);
  const [asking, setAsking] = useState(0);
  useEffect(() => {
    if (!shouldAsk) {
      return undefined;
    }
    let isCurrent = true;
    haveBackMySessions(api).then(
      () => {
        if (isCurrent) {
          setHasAsked(true);
        }
      },
      (cause: unknown) => {
        if (isCurrent) {
          setFailure({ cause });
        }
      },
    );
    return () => {
      isCurrent = false;
    };
  }, [api, shouldAsk, asking]);
  const isGone = shouldAsk && hasAsked && !page.hasMembership;
  const { over } = page;
  useEffect(() => {
    // Only while this is the page shown: a session that ended has taken its guest home already.
    if (isGone && navigation.route().screen === "together") {
      over.goneFromUnder();
    }
  }, [isGone, navigation, over]);
  return failure === undefined || hasAsked
    ? undefined
    : {
        failure: failure.cause,
        askAgain: () => {
          setFailure(undefined);
          setAsking((count) => count + 1);
        },
      };
}

/**
 * Takes the host's page home as the session it hosts ends, whatever page it shows (D389 §1): the
 * tab's voice is its one connection to the session on every page, a film's Play page or none, so
 * its end, as that connection is told, is heard here, with the device it moved to where it moved
 * (D740 §4).
 */
export function useHostLeavesAsTheSessionEnds(
  sessionId: number,
  endReason: TogetherEndReason | undefined,
  endMovedTo: string | undefined,
): void {
  const over = useHostsSessionOver();
  useEffect(() => {
    if (endReason !== undefined) {
      over(sessionId, endReason, { movedTo: endMovedTo });
    }
  }, [endReason, endMovedTo, over, sessionId]);
}

/**
 * Pauses video as the session this tab hosted, hostedId while it hosts one, moves to another of the
 * host's devices: the page stays, and the film plays on there, not here too (D740 §4).
 */
export function usePausesAsTheSessionMovesAway(
  video: VideoElement | null,
  hostedId: number | undefined,
): void {
  const elsewhere = useHostedElsewhere();
  const [lastHosted, setLastHosted] = useState(hostedId);
  const [movedAway, setMovedAway] = useState<number | undefined>(undefined);
  if (hostedId !== undefined && hostedId !== lastHosted) {
    setLastHosted(hostedId);
    setMovedAway(undefined);
  }
  if (
    hostedId === undefined &&
    lastHosted !== undefined &&
    elsewhere?.sessionId === lastHosted &&
    elsewhere.isGuest !== true
  ) {
    setLastHosted(undefined);
    setMovedAway(lastHosted);
  }
  // Paused once for each move, not again as the video changes and the person plays it alone.
  const pausedForRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (movedAway !== undefined && video !== null && pausedForRef.current !== movedAway) {
      pausedForRef.current = movedAway;
      video.pause();
    }
  }, [movedAway, video]);
}
