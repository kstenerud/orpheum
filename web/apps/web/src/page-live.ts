// SPDX-License-Identifier: MPL-2.0

/**
 * The page's live connection (D337 §2) while it is signed in: open, telling the server where its tab
 * is, a cast handed to it received and its film's Play page opened; what every signed-in screen
 * reads of it through useLive. LiveProvider (live.tsx) holds it.
 */

import {
  createLiveConnection,
  type LiveConnection,
  type LiveSnapshot,
} from "@orpheum/sdk/live-connection";
import type {
  CastSending,
  CastToReceive,
  GuestReady,
  OwnSession,
} from "@orpheum/sdk/live-messages";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type Context,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";

import { builtScriptOf } from "./app-update.ts";
import { tabStorage } from "./browser-storage.ts";
import { endCastRetrying } from "./cast.ts";
import { forgetReceiving, markReceiving, wasReceiving } from "./cast-receiving-mark.ts";
import { useCastAccepting } from "./cast-receiver-moves.ts";
import { useAnswersLiveVersionRefusal } from "./live-version-refusal.ts";
import type { Navigation } from "./navigation.ts";
import { showNotice } from "./notice.ts";
import { problemText } from "./problem.ts";
import { resumes, type Route } from "./router.ts";
import { useServices, useToken } from "./services.ts";
import { useChecksTheSessionWhenRefused } from "./session-check.ts";
import {
  attachLive,
  detachLive,
  noteReceived,
  readCastReceived,
  useCastReceived,
} from "./session-store.ts";
import { hasPageBeenPressed } from "./start-refused.ts";
import { useReadsMyDevicesAgainAsTheyChange } from "./my-devices.ts";
import { useOwnSessionTaken, useReadsMyPlayingAgainAsItChanges } from "./my-playing.ts";
import { MeContext } from "./signed-in-me.ts";
import { useHasBackMySessionsAsTheyChange } from "./together-mine.ts";
import { monotonicMs } from "./use-together.ts";
import { leaveFullScreen, type CastAnswer } from "./cast-start-press.ts";
import { pageClaims } from "./page-build.ts";

/** What every signed-in screen knows of the page's live connection (D337 §2). */
export interface Live {
  /**
   * Whether the live connection is up. While it is not, the lists below are as last told and may be
   * stale (a device gone, a cast over); true with no live connection, which lists nothing.
   */
  readonly isConnected: boolean;
  /** The person's devices connected now, this one among them, by id; empty until told. */
  readonly connectedDeviceIds: readonly number[];
  /** Those of connectedDeviceIds with an Orpheum tab in front, which a cast goes to (D338 §2). */
  readonly inFrontDeviceIds: readonly number[];
  /** The person's devices receiving a cast now, which no device may cast to (D386 §1). */
  readonly receivingDeviceIds: readonly number[];
  /** The cast this device receives now, until it ends here. */
  readonly receiving: CastToReceive | undefined;
  /** The cast this device sends now, as the server last said (D364 §6); undefined for none. */
  readonly sending: CastSending | undefined;
  /**
   * The cast the server, ending it, said a person stopped with its receiver, a Google Cast device's,
   * still its own (D686 §1): read with sending's end, in the same render; undefined for any other end.
   */
  readonly castStoppedWithItsReceiver: number | undefined;
  /**
   * The cast the server, ending it here, said went on from another device of the person's, a move
   * having taken it along (D871 §6): read with sending's end, in the same render; undefined for any
   * other end.
   */
  readonly castMovedOn: number | undefined;
  /**
   * Whether the server has said what this device sends since the page loaded, so a Play may go by
   * sending (PlayOrSendOn); true with no live connection, which sends nothing.
   */
  readonly isSendingKnown: boolean;
  /**
   * Whether sending is the server's word on the live connection up now: connected, and told what this
   * device sends on the socket open now, which the server says as each connection opens (D634). False
   * with no live connection; while it is down, when sending is only as last told, perhaps a cast long
   * over; and on a socket opened again until it says it, though it may say the devices a moment before.
   */
  readonly isSendingToldNow: boolean;
  /**
   * The press that started the cast received, and its full screen, where the page waited for one
   * (D468 §2, D358 §2).
   */
  readonly answer: CastAnswer | undefined;
  /**
   * Ends receiving here and sends the device to its home page: the cast ended, however it ended
   * (D384 §1), as by Stop casting, its session's end, its controller gone or control taken back here
   * (D385 §1).
   */
  readonly leaveReceiving: () => void;
  /**
   * Whether this page, loaded again while its tab received a cast (a reload, a deploy), does not know
   * yet whether that cast goes on, while which a Play page holds its film (PlayOrSendOn): one that does
   * not is left for home (D384 §1, useLeavesACastNoOneControls).
   */
  readonly isReceivingInDoubt: boolean;
  /**
   * Calls listener with each guest receiver the core says is ready from now on, a guest receiver this
   * device asked a grant for (D684 §1); returns the unsubscribing. With no live connection, it hears
   * nothing.
   */
  readonly hearGuestReady: (listener: (ready: GuestReady) => void) => () => void;
  /**
   * This device's own session (D829 §1), which its Play page plays alone through: one object while
   * the session lasts, by the credential it was first handed, which a socket opened again does not
   * take back; undefined until handed, and with no live connection.
   */
  readonly ownSession: OwnSession | undefined;
}

/** Hears nothing: no live connection says a guest receiver is ready. */
const hearNoGuestReady = (): (() => void) => () => undefined;

const nothingLive: Live = {
  isConnected: true,
  connectedDeviceIds: [],
  inFrontDeviceIds: [],
  receivingDeviceIds: [],
  receiving: undefined,
  sending: undefined,
  castStoppedWithItsReceiver: undefined,
  castMovedOn: undefined,
  isSendingKnown: true,
  isSendingToldNow: false,
  answer: undefined,
  leaveReceiving: () => undefined,
  isReceivingInDoubt: false,
  hearGuestReady: hearNoGuestReady,
  ownSession: undefined,
};

export const LiveContext: Context<Live> = createContext<Live>(nothingLive);

/** The page's live connection as every signed-in screen reads it. */
export function useLive(): Live {
  return use(LiveContext);
}

const noDevices: readonly number[] = [];

/** Reads who is signed in again, the shell's read, each time changes counts up past 0. */
function useReadsMyRightsAgainAsTheyChange(changes: number): void {
  const readMeAgain = use(MeContext)?.readMeAgain;
  useEffect(() => {
    if (changes > 0) {
      readMeAgain?.();
    }
  }, [changes, readMeAgain]);
}

/**
 * Reads again what the server says changed of the person's, on any of their devices: their Watch
 * Together part, and their devices (D752 §6). Their devices are read again at a change of their
 * part too, since the list says which are in their session, never a cast target (D384 §3): a
 * television whose session ended stayed off Cast's menu until a reload (the owner, 2026-12-23). Who
 * is signed in is read again at a change of their part as well, since its rights mask browsing while
 * they are a guest (D871 §12): a phone that joined kept asking for the libraries the core refused.
 * What their devices play is read again for the sheet's Playing (D872 §1).
 */
function useReadsAgainWhatChanged(snapshot: LiveSnapshot | undefined): void {
  const togetherChanges = snapshot?.togetherChanges ?? 0;
  useHasBackMySessionsAsTheyChange(togetherChanges);
  useReadsMyRightsAgainAsTheyChange(togetherChanges);
  useReadsMyDevicesAgainAsTheyChange((snapshot?.devicesChanges ?? 0) + togetherChanges);
  useReadsMyPlayingAgainAsItChanges(localDevicesChangesOf(snapshot, togetherChanges));
}

/**
 * What the person's devices this device lists are made of, as a value that differs at each change: what
 * they play or a move of network, their Watch Together sessions, and the devices connected and in front
 * (D875 §7 item 1).
 */
function localDevicesChangesOf(
  snapshot: LiveSnapshot | undefined,
  togetherChanges: number,
): string {
  if (snapshot === undefined) {
    return "";
  }
  const { playingChanges, devicesChanges, deviceIds, inFrontDeviceIds } = snapshot;
  return [playingChanges, devicesChanges, togetherChanges, deviceIds, inFrontDeviceIds]
    .map(String)
    .join("/");
}

/**
 * The page's live connection while it is signed in, as LiveProvider (live.tsx) holds it: what every
 * signed-in screen reads of it, and the cast handed to a page never pressed, held for its press.
 * Checks the session when the live connection is refused, reads again what changed
 * of theirs and marks the live connection open while it is.
 */
export function usePageLive(): {
  readonly live: Live;
  readonly received: Received;
} {
  const { navigation } = useServices();
  const { connection, snapshot } = usePageLiveConnection();
  useChecksTheSessionWhenRefused(snapshot?.isRefused === true);
  useAnswersLiveVersionRefusal(snapshot?.isConnected === true, snapshot?.refusalReason);
  useReadsAgainWhatChanged(snapshot);
  useMarksTheLiveOpen(snapshot?.isConnected === true);
  const received = useReceiving(connection, navigation, snapshot?.sending?.isAccepted === true);
  const isInDoubt = useLeavesACastNoOneControls(snapshot?.isReceiveKnown === true, received);
  const listed = useLiveOf(snapshot, received, isInDoubt);
  const hearGuestReady = connection?.hearGuestReady ?? hearNoGuestReady;
  const ownSession = useOwnSessionTaken(useOwnSessionKept(snapshot));
  const live = useMemo(
    (): Live => ({ ...listed, hearGuestReady, ownSession }),
    [listed, hearGuestReady, ownSession],
  );
  return { live, received };
}

/**
 * The page's live connection while it is signed in, open while the provider shows, telling the
 * server where its tab is, and what it knows now; both undefined signed out.
 */
function usePageLiveConnection(): {
  readonly connection: LiveConnection | undefined;
  readonly snapshot: LiveSnapshot | undefined;
} {
  const token = useToken();
  const { openTogetherSocket, onPathBack, firstRead } = useServices();
  const connection = useMemo(
    (): LiveConnection | undefined =>
      token === undefined
        ? undefined
        : createLiveConnection({
            // What this device sends, as the page's start said, until the socket says (D723 §6).
            sendingAtStart: firstRead?.takeSending(),
            sessionToken: token,
            clientScript: builtScriptOf(document),
            ...pageClaims(document),
            openSocket: openTogetherSocket,
            monotonicMs,
            isInFront: isTabInFront,
            // Heard as the session connection hears its page, one mechanism: shown again, or the way
            // to the core back, its socket is checked at once; left, it closes until the page returns.
            page: document,
            pathBack: onPathBack,
            leftPage: window,
          }),
    [token, openTogetherSocket, onPathBack, firstRead],
  );
  if (connection !== undefined) {
    attachLive(connection, false); // the store reads it from this render on, telling no one
  }
  useEffect(() => {
    if (connection === undefined) {
      return undefined;
    }
    attachLive(connection, true);
    connection.open();
    return () => {
      connection.close();
      detachLive(connection);
    };
  }, [connection]);
  useTellsWhereTheTabIs(connection);
  const snapshot = useSyncExternalStore(
    connection?.subscribe ?? subscribeToNothing,
    connection?.snapshot ?? noSnapshot,
    noSnapshot, // rendered on a server, as a test renders a page to markup, nothing is live
  );
  return { connection, snapshot };
}

/**
 * What every signed-in screen knows of the live connection, from its snapshot, what it received, and
 * whether a cast received before the page loaded again is in doubt.
 */
function useLiveOf(
  snapshot: LiveSnapshot | undefined,
  received: Received,
  isReceivingInDoubt: boolean,
): Omit<Live, "hearGuestReady" | "ownSession"> {
  const { receiving, answer, leaveReceiving } = received;
  const isConnected = snapshot?.isConnected ?? true;
  const isSendingToldNow = snapshot?.isConnected === true && snapshot.isSendingToldOnSocket;
  const castStoppedWithItsReceiver = castStoppedWithItsReceiverOf(snapshot);
  const castMovedOn = castMovedOnOf(snapshot);
  return useMemo(
    (): Omit<Live, "hearGuestReady" | "ownSession"> => ({
      isConnected,
      connectedDeviceIds: snapshot?.deviceIds ?? noDevices,
      inFrontDeviceIds: snapshot?.inFrontDeviceIds ?? noDevices,
      receivingDeviceIds: snapshot?.receivingDeviceIds ?? noDevices,
      receiving,
      sending: snapshot?.sending,
      castStoppedWithItsReceiver,
      castMovedOn,
      isSendingKnown: snapshot?.isSendingKnown ?? true,
      isSendingToldNow,
      answer,
      leaveReceiving,
      isReceivingInDoubt,
    }),
    [
      isConnected,
      snapshot?.deviceIds,
      snapshot?.inFrontDeviceIds,
      snapshot?.receivingDeviceIds,
      snapshot?.sending,
      castStoppedWithItsReceiver,
      castMovedOn,
      snapshot?.isSendingKnown,
      isSendingToldNow,
      receiving,
      answer,
      leaveReceiving,
      isReceivingInDoubt,
    ],
  );
}

/**
 * The device's own session as first handed, kept while handed the same session again: each socket
 * opened again hands it by a new credential, and the first still attaches while the session lasts
 * (OpenOwn), so its player is not attached again at each.
 */
function useOwnSessionKept(snapshot: LiveSnapshot | undefined): OwnSession | undefined {
  const handed = snapshot?.ownSession;
  const [kept, setKept] = useState(handed);
  // Undefined again only with a new connection, signed out or in as another: none kept then.
  if (handed?.sessionId !== kept?.sessionId) {
    setKept(handed);
  }
  return kept;
}

/**
 * Leaves a cast no one controls (D383 §2, D384 §1): this page loaded again while its tab received a
 * cast (a reload, a deploy), and once the server has said whether it hands the device a cast as it
 * connects (the snapshot's isReceiveKnown), it handed none, or one the server would not let it take
 * (gone by then), so the cast is over unseen; a cast's page, its film's Play page or the ready page,
 * goes home in its place, and the mark that the tab received is forgotten. Whether the cast is still
 * in doubt: until then, a cast being taken or waiting for its press (D468 §2) among it.
 */
function useLeavesACastNoOneControls(isReceiveKnown: boolean, received: Received): boolean {
  const { navigation } = useServices();
  const [doubt, setDoubt] = useState<"inDoubt" | "over" | "settled">(() =>
    wasReceiving(tabStorage()) ? "inDoubt" : "settled",
  );
  if (doubt === "inDoubt" && received.receiving !== undefined) {
    setDoubt("settled"); // handed again and taken: the cast goes on
  } else if (doubt === "inDoubt" && isReceiveKnown && received.taking === undefined) {
    setDoubt("over");
  }
  useEffect(() => {
    if (doubt !== "over") {
      return;
    }
    forgetReceiving(tabStorage());
    const { screen } = navigation.route();
    if (screen === "play" || screen === "cast-ready") {
      sendHome(navigation);
    }
  }, [doubt, navigation]);
  return doubt === "inDoubt";
}

/**
 * Marks whether the live connection is open (Services.liveOpen), so the session's minute check rests
 * while it is and asks again once it is not, or the provider is gone (signed-out-watch.ts).
 */
function useMarksTheLiveOpen(isConnected: boolean): void {
  const { liveOpen } = useServices();
  useEffect(() => {
    liveOpen?.mark(isConnected);
    return () => {
      liveOpen?.mark(false);
    };
  }, [isConnected, liveOpen]);
}

/** Whether the page's tab is in front: shown, not behind another tab or a minimised window. */
function isTabInFront(): boolean {
  return document.visibilityState === "visible";
}

/** Tells the server each time the page's tab comes to the front or goes behind (D338 §2). */
function useTellsWhereTheTabIs(connection: LiveConnection | undefined): void {
  useEffect(() => {
    if (connection === undefined) {
      return undefined;
    }
    const moved = (): void => {
      connection.showFront(isTabInFront());
    };
    document.addEventListener("visibilitychange", moved);
    return () => {
      document.removeEventListener("visibilitychange", moved);
    };
  }, [connection]);
}

/**
 * What useReceiving gives the provider: Live's part, the cast it is taking, and the one of those
 * that waits for the press that starts it.
 */
export interface Received extends Pick<Live, "receiving" | "answer" | "leaveReceiving"> {
  /** The cast arrived and being taken, the server told, or waiting for its press (D468). */
  readonly taking: CastToReceive | undefined;
  /** The cast held, untaken, on a page never pressed since it loaded, until its press (D468 §2). */
  readonly held: CastToReceive | undefined;
  /** Told the press that starts held, which receives it. */
  readonly onPressed: (answer: CastAnswer) => void;
  /** Told that held ended before its press, its sender gone. */
  readonly onHeldGone: () => void;
}

/**
 * The cast connection hands this device, and what it does with it: one arriving while the device
 * receives none is taken, the server told so its sender hands its playback off (D468 §1, §3), at
 * once where the page has been pressed since it loaded, and received then, or at the press that
 * starts it where not (D468 §2, R33); one arriving while it receives one, the same cast handed again, is received
 * at once (no other cast takes a receiving device over, D386 §1). A cast received opens its film's Play page, or with nothing playing the full-screen ready
 * page (D364 §5), marking the tab as receiving (D383 §2); handed again as the
 * connection came back, it is received already, unless the page left it; handed again with another
 * film, or nothing, the person played another on the sender (D364 §3) or the cast moved on to the
 * next episode (plans/up-next.md), which plays. isSendingAccepted: whether a cast this device sends
 * has been taken; one taken while it receives is the film cast onward from it, which it no longer
 * plays, so it receives no more, where it stands (useLetsGoOnceItCastsOnward).
 */
function useReceiving(
  connection: LiveConnection | undefined,
  navigation: Navigation,
  isSendingAccepted: boolean,
): Received {
  const { api } = useServices();
  const receiving = useCastReceived();
  const isReceivingRef = useRef(false);
  const receivedRef = useRef<CastToReceive | undefined>(undefined);
  const castLeftRef = useRef<number | undefined>(undefined);
  const receive = useCallback(
    (handed: CastToReceive) => {
      markReceiving(tabStorage(), handed.castId);
      isReceivingRef.current = true;
      const received = receivedRef.current;
      const isSame = received?.castId === handed.castId && received.fileId === handed.fileId;
      const shown = receivedRoute(handed);
      if (!isSame || navigation.route().screen !== shown.screen) {
        navigation.go(shown);
      }
      receivedRef.current = handed;
      const current = readCastReceived();
      const isKept =
        current?.castId === handed.castId &&
        current.fileId === handed.fileId &&
        current.membershipCredential === handed.membershipCredential &&
        isSamePart(current, handed);
      if (!isKept) {
        noteReceived(handed);
      }
    },
    [navigation],
  );
  const refs = useMemo((): TakingRefs => ({ isReceivingRef, receivedRef, castLeftRef }), []);
  const taken = useTaking(connection, refs, receive);
  // A cast that ended, not cast onward, leaves castLeftRef as it was: the core hands it no more, and
  // a cast handed later by its id is another, the core started again since (the owner's walk,
  // 2026-12-27: a television that had received cast 16 dropped the next cast 16 unanswered).
  const forget = useCallback(() => {
    isReceivingRef.current = false;
    receivedRef.current = undefined;
    forgetReceiving(tabStorage());
    noteReceived(undefined);
  }, []);
  const leaveReceiving = useCallback(() => {
    forget();
    sendHome(navigation);
  }, [forget, navigation]);
  const endAsCastOnward = useCallback(() => {
    const castId = receivedRef.current?.castId;
    castLeftRef.current = castId;
    forget();
    if (castId !== undefined) {
      endCastRetrying(api, castId, "receiverCastOnward").catch(() => undefined);
    }
  }, [api, forget]);
  useLetsGoOnceItCastsOnward(isSendingAccepted && receiving !== undefined, endAsCastOnward);
  return { receiving, leaveReceiving, ...taken };
}

/**
 * Lets the cast this device receives go once it casts the film onward, its own cast to another
 * device taken (the owner, 2026-12-23: a Mac that received the television's cast and cast it to a
 * Chromecast kept "Stop casting here" up, though it played the cast no more): forgotten here, the
 * page where it stands, playing nothing of it, and ended at the core as cast onward, at once, so
 * its sender has the film back paused and no part in the onward cast (D809 §1, §2), not playing it
 * again beside the device it went on to as the receiver fell silent (CastSilentAfter). Handed
 * again before the end is heard, it is not taken again (useTaking).
 */
function useLetsGoOnceItCastsOnward(isCastingOnward: boolean, letGo: () => void): void {
  useEffect(() => {
    if (isCastingOnward) {
      letGo();
    }
  }, [isCastingOnward, letGo]);
}

/**
 * Sends a receiver whose cast ended to its home page, in the current page's place, out of the full
 * screen the press that started it asked for (D384 §1, the owner: "it's probably best from a UX
 * perspective for a castee to go back to the home page whenever its cast ends"). A Play page of the cast's that Back reaches
 * later shows its title's page, never playing (D383 §1).
 */
function sendHome(navigation: Navigation): void {
  leaveFullScreen(document);
  navigation.replace({ screen: "home" });
}

/**
 * What useTaking reads of useReceiving's: whether the tab receives a cast, the cast it receives, and
 * the cast it last let go, which it never takes again.
 */
interface TakingRefs {
  readonly isReceivingRef: RefObject<boolean>;
  readonly receivedRef: RefObject<CastToReceive | undefined>;
  readonly castLeftRef: RefObject<number | undefined>;
}

/** A cast being taken: the server being told (isHeld false), or taken and waiting for its press. */
interface Taking {
  readonly cast: CastToReceive;
  readonly isHeld: boolean;
}

/**
 * Takes each cast the connection hands: the cast the tab receives, handed again, received at once
 * (receive); another, from another sender while the tab receives one, taken as any is, the last cast
 * winning (D337 §6), where it was received untold and its sender kept asking until the server ended
 * it unanswered (the torture walk, 2026-12-28); else, where the page has been pressed since it loaded (hasPageBeenPressed), taken, the
 * server told at once with nothing asked (D468 §1, §3), and received then; where not, held for the
 * press that starts it (D468 §2), the server told only at that press and the cast received then,
 * with it. Its sender plays the film on until the server is told, and gives the asking up
 * unanswered after castTakenWithinMs, which ends the cast held (D752 §12, R33). One the server will
 * not let it take, its sender gone by then (stopped, gave up, or the server restarted and lost it),
 * is received not at all, a notice saying so.
 */
function useTaking(
  connection: LiveConnection | undefined,
  refs: TakingRefs,
  receive: (handed: CastToReceive) => void,
): Pick<Received, "taking" | "held" | "answer" | "onPressed" | "onHeldGone"> {
  const [answer, setAnswer] = useState<CastAnswer | undefined>(undefined);
  const { taking, takingRef, settle, take, accept } = useTake(receive);
  useEffect(() => {
    if (connection === undefined) {
      return undefined;
    }
    return connection.subscribe(() => {
      const handed = connection.snapshot().receive;
      if (handed === undefined) {
        return;
      }
      connection.takeReceive();
      if (handed.castId === refs.castLeftRef.current) {
        return; // the cast this device let go as it cast the film onward, not yet ended
      }
      if (refs.isReceivingRef.current && refs.receivedRef.current?.castId === handed.castId) {
        receive(handed);
        return;
      }
      take(handed);
    });
  }, [connection, refs, receive, take]);
  const onPressed = useCallback(
    (given: CastAnswer) => {
      const held = takingRef.current;
      if (held === undefined) {
        settle();
        return;
      }
      accept(held, () => {
        setAnswer(given);
        receive(held);
      });
    },
    [accept, receive, settle, takingRef],
  );
  return {
    taking: taking?.cast,
    held: taking?.isHeld === true ? taking.cast : undefined,
    answer,
    onPressed,
    onHeldGone: settle,
  };
}

/** What useTake gives useTaking. */
interface Take {
  /** The cast being taken, or held for its press. */
  readonly taking: Taking | undefined;
  /** taking's cast meanwhile, which an answer for another cast finds gone. */
  readonly takingRef: RefObject<CastToReceive | undefined>;
  /** Ends the cast's taking. */
  readonly settle: () => void;
  /** Takes a cast handed: told the server at once where the page has been pressed, else held. */
  readonly take: (handed: CastToReceive) => void;
  /** Tells the server the cast is taken, then onTaken; a refusal shows its notice instead. */
  readonly accept: (handed: CastToReceive, onTaken: () => void) => void;
}

/**
 * useTaking's cast being taken (taking, and takingRef its cast meanwhile), its end (settle), and its
 * take of a cast handed: the server told at once and the cast received where the page has been
 * pressed, else held untold for its press, which tells it (accept). One the server refuses settled,
 * the full screen the press asked left, a notice saying so. An answer for a cast no longer
 * takingRef's (handed again since, or over) is dropped.
 */
function useTake(receive: (handed: CastToReceive) => void): Take {
  const { t } = useTranslation();
  const acceptCast = useCastAccepting();
  const [taking, setTaking] = useState<Taking | undefined>(undefined);
  const takingRef = useRef<CastToReceive | undefined>(undefined);
  const settle = useCallback(() => {
    takingRef.current = undefined;
    setTaking(undefined);
  }, []);
  const accept = useCallback(
    (handed: CastToReceive, onTaken: () => void) => {
      takingRef.current = handed;
      setTaking({ cast: handed, isHeld: false });
      acceptCast(handed.castId).then(
        () => {
          if (takingRef.current !== handed) {
            return; // handed again since, or over
          }
          settle();
          onTaken();
        },
        (cause: unknown) => {
          if (takingRef.current !== handed) {
            return;
          }
          settle();
          leaveFullScreen(document);
          showNotice(
            problemText(t, cause, {
              notFound: t("castStart.stoppedBeforeTaken", { device: handed.fromDeviceName }),
            }),
          );
        },
      );
    },
    [acceptCast, settle, t],
  );
  const take = useCallback(
    (handed: CastToReceive) => {
      if (hasPageBeenPressed()) {
        accept(handed, () => {
          receive(handed);
        });
        return;
      }
      // Untold until its press: its sender plays on meanwhile, and gives up unanswered (R33).
      takingRef.current = handed;
      setTaking({ cast: handed, isHeld: true });
    },
    [accept, receive],
  );
  return { taking, takingRef, settle, take, accept };
}

/**
 * Whether a cast handed again takes the same part in Watch Together as the one received: in no
 * session, or in one as its host's player, or as a guest's. A host who starts Watch Together while
 * they cast has the cast handed again with their part in it, the same film playing on, and the
 * receiver takes it, leading that one session (D364 §11, D372 §8). The core hands a receiver the
 * credential it holds again while that still admits it, so one that differs is taken too (receive):
 * the one held was let go, and a television that kept playing by it played a part no longer its own
 * (the torture walk on staging, 2026-12-27, Finding C; D871 §3).
 */
function isSamePart(received: CastToReceive, handed: CastToReceive): boolean {
  return (
    (received.togetherCredential === undefined) === (handed.togetherCredential === undefined) &&
    (received.isTogetherFollower === true) === (handed.isTogetherFollower === true)
  );
}

/** Where a cast received shows: its film's Play page, or the ready page between videos (D364 §5). */
function receivedRoute(handed: CastToReceive): Route {
  if (handed.fileId === 0) {
    return { screen: "cast-ready" };
  }
  // It plays as the title it was opened from (B0 question 20).
  const { fileId, itemId } = handed;
  return itemId === undefined
    ? { screen: "play", fileId, start: resumes }
    : { screen: "play", fileId, itemId, start: resumes };
}

const subscribeToNothing = (): (() => void) => () => undefined;
const noSnapshot = (): undefined => undefined;

/** The cast snapshot's sending message said a person stopped with its receiver still its own (D686 §1). */
function castStoppedWithItsReceiverOf(snapshot: LiveSnapshot | undefined): number | undefined {
  return snapshot?.castStoppedWithItsReceiver;
}

/** The cast snapshot's sending message said went on from another device of the person's (D871 §6). */
function castMovedOnOf(snapshot: LiveSnapshot | undefined): number | undefined {
  return snapshot?.castMovedOn;
}
