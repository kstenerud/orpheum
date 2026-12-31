// SPDX-License-Identifier: MPL-2.0

/**
 * The Cast menu's Chromecast (D465 §3): in Chrome alone, Chrome's own picker finds a Google Cast
 * device on the network, the loader's receiver application is launched on it (D465 §5), and it is
 * handed a grant for one cast (D465 §2) over the Cast channel, the only place the grant goes. Once it
 * says it is ready, the cast is made to it as to any of the person's devices (cast.ts's startCast),
 * and the Cast session and the cast end together, whichever ends first: the session's end ends the
 * cast, and the cast's end finishes the page with the session, which tells the receiver it is done
 * with its device and leaves, the receiver alone stopping its application (D661), since another
 * sender's cast may hold it now.
 */

import type { Api } from "@orpheum/sdk/client";
import type { PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import { attachLogDetail } from "@orpheum/sdk/problem";
import { waitMs } from "@orpheum/sdk/wait-ms";
import { useEffect, useMemo } from "react";

import { endCastRetrying, startCast, type Cast, type CastFilm } from "./cast.ts";
import { beginCastAttempt, castAttemptEventsText } from "./cast-attempt-events.ts";
import {
  receiverDiscoveryOf,
  receiverReachOf,
  type ReceiverDiscovery,
  type ReceiverReach,
} from "./cast-reach.ts";
import {
  receiverAppIdOf,
  at,
  channelOf,
  isCancelledByThePerson,
  isNotListenedOn,
  loadCastSender,
  onCastSessionJoined,
  openCastSession,
  type CastChannel,
} from "./cast-sdk.ts";
import { tellCastSessionLinked, tellCastSessionLost } from "./cast-session-lost.ts";
import { tellsOfVersionStop } from "./cast-version-stop.ts";
import { chromecastSendingNow } from "./google-cast-connecting.ts";
import { GuestCastFailure, readyHeard, type HearGuestReady } from "./google-cast-ready.ts";
import { idempotent, newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { dataOrThrow } from "./problem.ts";
import { useServices, type AskGuestCastGrant, type Services } from "./services.ts";
import { membershipHeaders } from "./together-storage.ts";
import { useLive } from "./page-live.ts";

/** The namespace the sender and the receiver speak on of a cast under a grant. */
export const guestCastNamespace = "urn:x-cast:org.orpheum.cast";

/**
 * Whether this browser is Google's Chrome, on a computer or on Android, which alone casts to a Google
 * Cast device from a web page: its client hints name it. Edge, Opera and Android's WebView name
 * themselves; Safari, Firefox and every browser on an iPhone or iPad give no hints at all.
 */
export function isChromeBrowser(browser: unknown = globalThis.navigator): boolean {
  const brands = at(browser, "userAgentData", "brands");
  return (
    Array.isArray(brands) && brands.some((entry: unknown) => at(entry, "brand") === "Google Chrome")
  );
}

/**
 * Asks the core of api for a grant for one cast to the Google Cast device receiverName (D465 §2),
 * under a key of its own, as the menu's choice sends it: a repeat is answered with the first grant.
 */
export function askGuestCastGrantOf(api: Api): AskGuestCastGrant {
  return async (receiverName) =>
    dataOrThrow(
      await api.POST("/me/casts/guest-grants", {
        body: { receiverName },
        ...idempotent(newIdempotencyKey()),
      }),
    ).grant;
}

/**
 * Asks the core of api, by the credential of a Watch Together guest's membership, for a grant for
 * the Google Cast device receiverName to take the guest's part in their session (D518 §1), under a
 * key of its own, as the menu's choice sends it: a repeat is answered with the first grant.
 */
export function askTogetherCastGrantOf(api: Api, credential: string): AskGuestCastGrant {
  return async (receiverName) =>
    dataOrThrow(
      await api.POST("/together/cast-grants", {
        headers: { ...idempotent(newIdempotencyKey()).headers, ...membershipHeaders(credential) },
        body: { receiverName },
      }),
    ).grant;
}

/**
 * A Watch Together guest's ask for a cast grant, by their membership's credential
 * (askTogetherCastGrantOf), where isOffered; undefined where not. The same ask while those stay.
 */
export function useTogetherCastGrantAsking(
  credential: string,
  isOffered: boolean,
): AskGuestCastGrant | undefined {
  const { api } = useServices();
  return useMemo(
    () => (isOffered ? askTogetherCastGrantOf(api, credential) : undefined),
    [api, credential, isOffered],
  );
}

/**
 * What a page casts to a Google Cast device with: the loader's application, the grant, the reach,
 * and where the page has a live connection, the core's word that its receiver is ready (D684 §2).
 */
export interface GuestCastWays {
  readonly appId: string;
  readonly askGrant: AskGuestCastGrant;
  readonly discovery: ReceiverDiscovery;
  readonly hearGuestReady?: HearGuestReady | undefined;
}

/**
 * What the page at origin casts to a Google Cast device with, or undefined where it cannot, and the
 * Cast menu offers no Chromecast: a browser not Chrome; the core's own page, whose loader names no
 * receiver application and which no discovery reaches; or no way to ask for a grant.
 */
export function guestCastOf(
  services: Pick<Services, "castReceiverAppId" | "askGuestCastGrant" | "throughDiscovery">,
  origin: string,
  browser: unknown = globalThis.navigator,
): GuestCastWays | undefined {
  const { castReceiverAppId: appId, askGuestCastGrant: askGrant } = services;
  const discovery = receiverDiscoveryOf(services.throughDiscovery, origin);
  if (!isChromeBrowser(browser) || appId === undefined || askGrant === undefined) {
    return undefined;
  }
  return discovery === undefined ? undefined : { appId, askGrant, discovery };
}

/**
 * Casts film to the Google Cast device the person picks in Chrome's picker (the press that asks must
 * be the person's): its device ready, the cast is made to it as to any device of the person's, and
 * its Cast session linked to it (linkCastSession); answers the cast and the device's name, or
 * undefined where the person picked none. film is read as the cast is made, not at the press: the
 * picker and the device's launch take seconds, the film playing on here meanwhile, and a film read at
 * the press, still loading, went to the TV paused at its start (the owner, staging, 2026-11-27).
 * locator is the session's, which the device reaches the core by from away; showsLog, whether the
 * device shows its log on screen (the owner, 2026-11-12). onPicked is told the device's name once
 * its Cast session exists, the picker closed on it (D570 §2). abandon aborted gives the cast up
 * (D570 §3): the Cast session is ended at once, or as soon as the SDK makes it, no cast is made,
 * and one made meanwhile is ended (endCastRetrying, "stopped"); undefined then, as for no pick.
 * While it goes on, the Cast session it makes is no orphan (endOrphanedCastSession, D634).
 */
export async function castToAGoogleCastDevice(
  api: Api,
  ways: GuestCastWays,
  how: CastHow,
): Promise<{ readonly cast: Cast; readonly name: string } | undefined> {
  opening += 1;
  try {
    return await castWhileOpening(api, ways, how);
  } finally {
    opening -= 1;
  }
}

/** How castToAGoogleCastDevice casts: the session's locator, the film, the log, and its giving up. */
type CastHow = {
  readonly locator: string | undefined;
  readonly film: () => CastFilm | undefined;
  readonly showsLog: boolean;
} & Abandonable;

/**
 * How many casts to a Google Cast device are being opened now (castToAGoogleCastDevice): from the
 * picker until the cast is linked or given up, the page holds a Cast session the server does not
 * know of yet, which is no orphan (D634).
 */
let opening = 0;

/** castToAGoogleCastDevice's cast, counted in opening meanwhile. */
async function castWhileOpening(
  api: Api,
  ways: GuestCastWays,
  how: CastHow,
): Promise<{ readonly cast: Cast; readonly name: string } | undefined> {
  const isAbandoned = (): boolean => how.abandon?.aborted === true;
  let receiver: GuestReceiver | undefined;
  try {
    receiver = await openGuestReceiverBy(ways, how);
  } catch (cause) {
    if (isAbandoned()) {
      return undefined; // its session ended by the abandon, which is no failure
    }
    throw cause;
  }
  if (receiver === undefined) {
    return undefined;
  }
  const { channel, deviceId } = receiver;
  try {
    if (isAbandoned()) {
      finishQuietly(channel, deviceId);
      return undefined;
    }
    const cast = await startCast(api, deviceId, how.film());
    if (isAbandoned()) {
      finishQuietly(channel, deviceId);
      // Failing twice, the core ends it itself once its receiver is gone.
      endCastRetrying(api, cast.castId, "stopped").catch(() => undefined);
      return undefined;
    }
    linkCastSession(api, receiver, cast.castId);
    return { cast, name: channel.receiverName };
  } catch (cause) {
    finishQuietly(channel, deviceId);
    if (isAbandoned()) {
      return undefined;
    }
    throw cause;
  }
}

/**
 * How a Google Cast device being opened is given up (castToAGoogleCastDevice, D570): onPicked told
 * its name once its Cast session exists; abandon, aborted, ending that session at once, or the one
 * the SDK is making as soon as it exists.
 */
interface Abandonable {
  readonly onPicked?: ((name: string) => void) | undefined;
  readonly abandon?: AbortSignal | undefined;
}

/**
 * Opens the Google Cast device the person picks in Chrome's picker by ways, as openGuestReceiver
 * does, reaching the core by locator from away: a cast's device, or a Watch Together guest's whose
 * part it takes (D518 §1), whose grant askGrant asks for by their membership. Undefined where the
 * person picked none. A failure carries the attempt's Cast events to the core's log (VQ482).
 */
export async function openGuestReceiverBy(
  ways: GuestCastWays,
  how: {
    readonly locator: string | undefined;
    readonly showsLog: boolean;
    readonly soundRangeModeFor?: GrantHandOver["soundRangeModeFor"];
  } & Abandonable,
): Promise<GuestReceiver | undefined> {
  beginCastAttempt();
  try {
    const reach = receiverReachOf(ways.discovery, how.locator);
    if (reach === undefined || !(await loadCastSender())) {
      throw new GuestCastFailure("this page cannot cast to a Google Cast device");
    }
    return await openGuestReceiver(ways.appId, {
      askGrant: ways.askGrant,
      hearGuestReady: ways.hearGuestReady,
      reach,
      showsLog: how.showsLog,
      soundRangeModeFor: how.soundRangeModeFor,
      onPicked: how.onPicked,
      abandon: how.abandon,
    });
  } catch (cause) {
    // Its report (reportFailure) carries the attempt's Cast events to the core's log (VQ482).
    attachLogDetail(cause, castAttemptEventsText());
    throw cause;
  }
}

/** A Google Cast device ready for its cast: its Cast session, and the device the core made of it. */
export interface GuestReceiver {
  readonly channel: CastChannel;
  readonly deviceId: number;
}

/**
 * How long a receiver application being stopped may take to end its Cast session, in milliseconds,
 * before it is launched again regardless. A justified constant: a Chromecast stops one in about one.
 */
const receiverStopsWithinMs = 5000;

/**
 * Opens a Cast session with the receiver application appId on the device the person picks in
 * Chrome's picker, hands it a grant for one cast (askGrant), how to reach the core (reach) and
 * whether to show its log (showsLog), and answers it once it says it is ready; undefined where the
 * person closed the picker picking none. A device that fails has its Cast session ended. A receiver
 * page older than this one, left running across a deploy and joined rather than launched, does not
 * hear the grant: it is stopped and launched once more, so the device loads the page as it is now
 * (the owner, 2026-11-12).
 */
async function openGuestReceiver(
  appId: string,
  ways: GrantHandOver,
): Promise<GuestReceiver | undefined> {
  const first = await openSessionWith(appId);
  if (first === undefined) {
    return undefined;
  }
  ways.onPicked?.(first.receiverName);
  // Heard from the start: the failure below ends the session before it can be waited on.
  const firstEnded = endedOf(first);
  try {
    return await handGrant(first, ways);
  } catch (cause) {
    if (!isNotListenedOn(cause)) {
      throw cause;
    }
  }
  await Promise.race([firstEnded, waitMs(receiverStopsWithinMs)]);
  if (ways.abandon?.aborted === true) {
    return undefined; // given up before it was launched again
  }
  return await launchedAgain(appId, ways);
}

/**
 * The receiver launched again on the device picked, its older one stopped (openGuestReceiver), and
 * handed the grant; undefined where the person picks none this time.
 */
async function launchedAgain(
  appId: string,
  ways: GrantHandOver,
): Promise<GuestReceiver | undefined> {
  let again: CastChannel | undefined;
  try {
    again = await openSessionWith(appId);
  } catch (cause) {
    throw new GuestCastFailure(
      `the Google Cast device ran an older receiver, stopped, and could not be launched again: ${String(cause)}`,
    );
  }
  if (again === undefined) {
    return undefined;
  }
  try {
    return await handGrant(again, ways);
  } catch (cause) {
    throw isNotListenedOn(cause)
      ? new GuestCastFailure("the Google Cast device still runs a receiver older than this page")
      : cause;
  }
}

/** A Cast session with appId on the device the person picks; undefined where they pick none. */
async function openSessionWith(appId: string): Promise<CastChannel | undefined> {
  try {
    return channelOf(await openCastSession(appId), guestCastNamespace);
  } catch (cause) {
    if (isCancelledByThePerson(cause)) {
      return undefined;
    }
    throw cause;
  }
}

/**
 * What a Google Cast device is handed for its cast: a grant asked for it, how to reach the core, and
 * whether it shows its log on screen, said only where it does: a receiver hearing nothing of it, as
 * from an older sender, hides it, and an older receiver ignores it.
 */
interface GrantHandOver extends Abandonable {
  readonly askGrant: AskGuestCastGrant;
  /**
   * The core's word that a guest receiver is ready (D684 §2), taken for this hand-over's receiver
   * alone, or none where the page has no live connection: the receiver's word over the Cast session
   * then is its only one.
   */
  readonly hearGuestReady?: HearGuestReady | undefined;
  readonly reach: ReceiverReach;
  readonly showsLog: boolean;
  /**
   * The dynamic range kept for the device of a name (D598 §3), handed with its grant where one is: a
   * Watch Together guest by link's, kept in their browser; none, the film's own.
   */
  readonly soundRangeModeFor?:
    ((receiverName: string) => PlayerSoundRangeMode | undefined) | undefined;
}

/**
 * Hands channel's device its grant; answers it once it is ready, the page finished with its session
 * where it fails, and as ways' abandon is aborted, at once, or here where it was before the session
 * existed. A receiver older than the page, which does not hear the grant, is stopped instead, to be
 * launched again (openGuestReceiver). Ready is the receiver's word over the Cast session or the
 * core's on the live connection, whichever comes first (D684 §2): the core's is taken only from its
 * grant's sending until this wait ends, and only for a receiver of channel's name, so a word for an
 * earlier attempt's receiver, or another tab's of another name, starts nothing.
 */
async function handGrant(channel: CastChannel, ways: GrantHandOver): Promise<GuestReceiver> {
  const ready = readyHeard(channel, ways.hearGuestReady);
  const { abandon } = ways;
  abandon?.addEventListener(
    "abort",
    () => {
      ready.stop(); // waited on no longer, though the SDK says nothing of the session's end
      finishQuietly(channel, ready.heardDeviceId());
    },
    { once: true },
  );
  try {
    if (abandon?.aborted === true) {
      throw new GuestCastFailure("given up on before its session existed");
    }
    const grant = await ways.askGrant(channel.receiverName);
    const log = ways.showsLog ? { showsLog: true } : {};
    const soundRangeMode = ways.soundRangeModeFor?.(channel.receiverName);
    const range = soundRangeMode === undefined ? {} : { soundRangeMode };
    ready.hearCore();
    await channel.send({ type: "guest", grant, reach: ways.reach, ...log, ...range });
    return { channel, deviceId: await ready.deviceId };
  } catch (cause) {
    ready.stop();
    if (isNotListenedOn(cause)) {
      stopOlderQuietly(channel);
    } else {
      finishQuietly(channel, ready.heardDeviceId());
    }
    throw cause;
  }
}

/** Answers once channel's Cast session has ended. */
async function endedOf(channel: CastChannel): Promise<void> {
  await new Promise<void>((resolve) => {
    channel.onEnded(() => {
      resolve();
    });
  });
}

/**
 * The page is finished with channel's Cast session (D661), one the SDK may have ended already: the
 * receiver told it is done with deviceId, the device it answered ready as, if any (undefined where it
 * answered none), and the session left without stopping the receiver application, which another
 * sender's cast may hold now. The receiver decides whether it stops (regular-cast.ts).
 */
function finishQuietly(channel: CastChannel, deviceId: number | undefined): void {
  try {
    channel.finish(deviceId);
  } catch {
    // The session is gone already: nothing is left to leave.
  }
}

/**
 * Lets go of channel's Cast session, one perhaps ended already, its cast gone on from another device
 * (letGo, D871 §6): the receiver told nothing, it plays on.
 */
function letGoQuietly(channel: CastChannel): void {
  try {
    channel.letGo();
  } catch {
    // The session is gone already: nothing is left to let go of.
  }
}

/**
 * Stops channel's Cast session, one perhaps ended already, its cast stopped with its receiver still
 * its own (stopWithItsCast, D686 §2).
 */
function stopQuietly(channel: CastChannel): void {
  try {
    channel.stopWithItsCast();
  } catch {
    // The session is gone already: nothing is left to stop.
  }
}

/** Stops the older receiver channel's session runs (stopOlderReceiver), one perhaps ended already. */
function stopOlderQuietly(channel: CastChannel): void {
  try {
    channel.stopOlderReceiver();
  } catch {
    // The session is gone already: nothing is left to stop.
  }
}

/**
 * Finishes with each guest's Cast session let go of (D518, D661): the one receiver's held is finished
 * with when another replaces it, when it is set to none, and when the page that held it goes; the
 * device, told the guest's part it took is done, goes home.
 */
export function useEndsTheGuestCastLetGo(receiver: GuestReceiver | undefined): void {
  useEffect(
    () => () => {
      if (receiver !== undefined) {
        finishQuietly(receiver.channel, receiver.deviceId);
      }
    },
    [receiver],
  );
}

/**
 * The Cast session of the cast this page made to a Google Cast device, if any, and whether the live
 * connection has said this device sends it (isSent): the page keeps it across the Cast menu's
 * closing, which the cast's taking closes.
 */
let linked: (GuestReceiver & { readonly castId: number; readonly isSent: boolean }) | undefined;

/** The cast the live connection last said this device sends, which may be said before it is linked. */
let sentCastId: number | undefined;

/**
 * Links receiver's Cast session to the cast castId made to its device: the session ended from
 * Chrome's own Cast control ends the cast, as Stop casting does (endCastRetrying, "stopped"); one
 * ended with no Stop there, its device switched off, out of reach, or the phone's own Wi-Fi gone,
 * ends nothing: it is a hint the remote reaches for its receiver by (tellCastSessionLost) while the
 * cast's session shows no leader, a Chromecast still leading left to play on, and the remote gives
 * up a receiver unheard for its wait (D553 §5, D554 §1, §4, amending D552 §5). The cast's end
 * finishes the page with the session (castSentNow, D661): the receiver told it is done with its
 * device, and left. Linked again to castId, a session rejoined (rejoinCastSession), the one linked
 * before is let go of quietly: its passing neither ends the cast nor says it lost.
 */
export function linkCastSession(api: Api, receiver: GuestReceiver, castId: number): void {
  if (linked !== undefined && linked.castId !== castId) {
    endLinked("leave");
  }
  const { channel } = receiver;
  linked = { ...receiver, castId, isSent: sentCastId === castId };
  tellCastSessionLinked(castId);
  tellsOfVersionStop(channel, { castId });
  channel.onEnded((isStoppedThere) => {
    if (linked?.channel !== channel) {
      return; // its cast ended first, and ended it, or its session was rejoined as a new one
    }
    linked = undefined;
    if (!isStoppedThere) {
      tellCastSessionLost(castId);
      return;
    }
    // Failing twice, the core ends it itself once its receiver is gone.
    endCastRetrying(api, castId, "stopped").catch(() => undefined);
  });
}

/**
 * Tells the link which cast the live connection says this device sends now, castId, or undefined for
 * none, and what the server said of the cast it ended (ended): stopped by a person with its receiver
 * still its own (D686 §1), or gone on from another device, a move having taken it along (D871 §6).
 * The linked cast said sent and then no longer is over here (Stop casting, its receiver's end, the
 * server's, a move), and the page is finished with its Cast session (endLinked): stopping it where
 * the server said it was stopped (D686 §2), letting go of it where it went on, and otherwise leaving
 * it. Both are read from the one live message that ends the cast, so the word is never heard after
 * the end it goes with.
 */
function castSentNow(castId: number | undefined, ended: EndedCastWord): void {
  sentCastId = castId;
  if (linked === undefined) {
    return;
  }
  if (castId === linked.castId) {
    linked = { ...linked, isSent: true };
  } else if (linked.isSent) {
    endLinked(howLinkedEnds(linked.castId, ended));
  }
}

/** What the server said, ending a cast this device sent, of how it ended (D686 §1, D871 §6). */
interface EndedCastWord {
  readonly stoppedCastId: number | undefined;
  readonly movedOnCastId: number | undefined;
}

/** How the page ends castId's linked Cast session, as the server's word of its end says. */
function howLinkedEnds(castId: number, ended: EndedCastWord): "stop" | "letGo" | "leave" {
  if (ended.stoppedCastId === castId) {
    return "stop";
  }
  return ended.movedOnCastId === castId ? "letGo" : "leave";
}

/**
 * Links session, one the page has without Chrome's picker (cast-sdk.ts's onCastSessionJoined), to
 * the cast this device sends to a Google Cast device, sent, whose receiver is the device the live
 * connection names, unless it is linked already or another cast's session is linked (one being made
 * through the picker).
 */
function rejoinCastSession(
  api: Api,
  session: unknown,
  sent: { readonly castId: number; readonly deviceId: number },
): void {
  const { castId, deviceId } = sent;
  if (linked !== undefined && (linked.castId !== castId || linked.channel.isOf(session))) {
    return;
  }
  linkCastSession(api, { channel: channelOf(session, guestCastNamespace), deviceId }, castId);
}

/**
 * Rejoins the Cast session of the cast the live connection says this device sends to a Google Cast
 * device, so Chrome's own Stop still ends the cast, its session's loss is still a hint
 * (tellCastSessionLost), and the cast's end still ends the session: a page loaded again, as
 * Android's Chrome does with a tab left in the background, has none linked until the SDK joins the
 * session the page left running; and a page whose session Chrome gave up while it was away is
 * handed it back as a new object, which the link follows. In Chrome alone, under a loader naming the receiver application; opens no picker. Mounted where the
 * page always has it, the status tray.
 */
export function useRejoinsTheCastSessionOfItsCast(): void {
  const { api, castReceiverAppId: appId } = useServices();
  const sending = useLive().sending;
  const castId = sending?.isGuestReceiver === true ? sending.castId : undefined;
  const deviceId = sending?.receiverDeviceId;
  useEffect(() => {
    if (castId === undefined || deviceId === undefined || appId === undefined) {
      return undefined;
    }
    return hearJoinedCastSessions(appId, (session) => {
      rejoinCastSession(api, session, { castId, deviceId });
    });
  }, [api, appId, castId, deviceId]);
}

/**
 * Tells heard each Cast session of the receiver application appId the page has without Chrome's
 * picker (cast-sdk.ts's onCastSessionJoined), once the sender SDK loads, in Chrome alone; returns the
 * stopping. No sender here, nothing is heard.
 */
function hearJoinedCastSessions(appId: string, heard: (session: unknown) => void): () => void {
  if (!isChromeBrowser()) {
    return () => undefined;
  }
  let isOver = false;
  let stop: () => void = () => undefined;
  loadCastSender()
    .then((isAvailable) => {
      if (!isOver && isAvailable) {
        stop = onCastSessionJoined(appId, heard);
      }
    })
    .catch(() => undefined); // no sender here: nothing to hear
  return () => {
    isOver = true;
    stop();
  };
}

/** Finishes with the Cast session linked to castId, a cast its device did not take, if it is the one linked (D661). */
export function endCastSessionOf(castId: number): void {
  if (linked?.castId === castId) {
    endLinked("leave");
  }
}

/**
 * Finishes with the linked Cast session and forgets it. Its cast stopped with its receiver still its
 * own, by the server's word (D686 §2), it stops the session; its cast gone on from another device
 * (D871 §6), it lets go of it, the receiver told nothing; otherwise it leaves it (D661), its
 * receiver told the page is done with the device it cast to, which stops it unless it serves another
 * sender's cast now.
 */
function endLinked(how: "stop" | "letGo" | "leave"): void {
  if (linked === undefined) {
    return;
  }
  const { channel, deviceId } = linked;
  linked = undefined;
  if (how === "stop") {
    stopQuietly(channel);
  } else if (how === "letGo") {
    letGoQuietly(channel);
  } else {
    finishQuietly(channel, deviceId);
  }
}

/**
 * Finishes with the Cast session of a cast to a Google Cast device once the cast is over (D661), as the live
 * connection says it (castSentNow); mounted where the page always has it, the status tray, since the
 * Cast menu closes once the cast is taken. And while the server's word on the live connection up now
 * (Live's isSendingToldNow) is that this device sends no cast, it finishes with each Cast session of the
 * receiver application the page holds that is no cast's (endOrphanedCastSession, D634): one Chrome
 * kept after its cast ended while the page was away or its connection down, the phone otherwise
 * casting to a device the server says it is not. Never on the page's word before the server's, nor
 * on one kept from a connection lost, which a page loading or reconnecting during a live cast has.
 */
export function useEndsTheCastSessionWithItsCast(): void {
  const { castReceiverAppId: appId } = useServices();
  const { sending, isSendingToldNow, castStoppedWithItsReceiver, castMovedOn } = useLive();
  const castId = sending?.castId;
  useEffect(() => {
    castSentNow(castId, {
      stoppedCastId: castStoppedWithItsReceiver,
      movedOnCastId: castMovedOn,
    });
  }, [castId, castStoppedWithItsReceiver, castMovedOn]);
  const isToldNoneSent = isSendingToldNow && sending === undefined;
  useEffect(() => {
    if (!isToldNoneSent || appId === undefined) {
      return undefined;
    }
    return hearJoinedCastSessions(appId, (session) => {
      endOrphanedCastSession(session, appId);
    });
  }, [appId, isToldNoneSent]);
}

/**
 * Ends session, a Cast session the page holds while the server says this device sends no cast, where
 * it is of the receiver application appId and no cast's (D634): not the one linked to a cast, nor
 * while one is linked or a cast is being opened (opening), whose session exists a moment before the
 * server knows the cast. A session of another application, by the SDK's word, is never touched. The
 * page finishes with it naming no device, which it does not know (D661): a receiver taking no cast
 * stops, one taking another sender's cast stays.
 */
function endOrphanedCastSession(session: unknown, appId: string): void {
  if (linked !== undefined || opening > 0 || receiverAppIdOf(session) !== appId) {
    return;
  }
  finishQuietly(channelOf(session, guestCastNamespace), undefined);
}

/**
 * Ends a Google Cast device's connect (google-cast-connecting.ts, D570) as the live connection says
 * its cast is taken, the cast's page taking over in that render, or over untaken
 * (chromecastSendingNow); mounted where the page always has it, the status tray, since the Cast
 * menu closes at the pick.
 */
export function useEndsTheConnectingOnceTaken(): void {
  const sending = useLive().sending;
  const castId = sending?.castId;
  const isAccepted = sending?.isAccepted === true;
  useEffect(() => {
    chromecastSendingNow(castId, isAccepted);
  }, [castId, isAccepted]);
}

/**
 * What this page casts to a Google Cast device with, where the Cast menu offers Chromecast
 * (guestCastOf); Google's sender script is loaded then, at the menu's first opening, and not before
 * (D465 §3: the owner, 2026-11-12), so no page loads it until someone means to cast. Its grant is
 * the person's (useGuestCastAskingBy for another's).
 */
export function useGuestCast(): GuestCastWays | undefined {
  return useGuestCastAskingBy(useServices().askGuestCastGrant);
}

/**
 * What this page casts to a Google Cast device with, as useGuestCast, its grant asked for by
 * askGrant: a Watch Together guest's by their membership (D518), or none, where none is offered.
 */
export function useGuestCastAskingBy(
  askGrant: AskGuestCastGrant | undefined,
): GuestCastWays | undefined {
  const services = useServices();
  const { hearGuestReady } = useLive();
  const offered = guestCastOf(
    { ...services, askGuestCastGrant: askGrant },
    globalThis.location.origin,
  );
  const guest = offered === undefined ? undefined : { ...offered, hearGuestReady };
  const isOffered = guest !== undefined;
  useEffect(() => {
    if (isOffered) {
      loadCastSender().catch(() => undefined); // loaded again at the press, which says its failure
    }
  }, [isOffered]);
  return guest;
}
