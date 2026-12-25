// SPDX-License-Identifier: MPL-2.0

import { createApi, type Api } from "@orpheum/sdk/client";
import { targetOfGuestGrant, type HeldSession } from "@orpheum/sdk/core-target";
import type { PlaybackDecision } from "@orpheum/sdk/playback-request";
import { playerSoundRangeModeIn, type PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import { dataOrThrow, failureText, reportFailure } from "@orpheum/sdk/problem";
import { waitMs } from "@orpheum/sdk/wait-ms";

import { CastDevice } from "./device.ts";
import { reportFailuresThrough } from "./failure-reports.ts";
import type { FilmMoves } from "./film-moves.ts";
import { GuestPart } from "./guest-part.ts";
import { coreReachOf, reachThrough, type CoreReach, type Reached } from "./reach.ts";

/**
 * A cast to any Google Cast device under a grant for that cast alone (D465 §2): the sender's launch
 * message carries the grant and how to reach its core; the receiver trades the grant for a guest
 * session, tells the sender which device it is, and takes the cast as a device of the grant's
 * person (device.ts), keeping nothing: the guest's device is gone once its cast ends. A grant a Watch
 * Together guest by link asked for gives no session but a credential of their membership, with which
 * the receiver takes their part in their session (guest-part.ts, D518 §1).
 */

/** The namespace a sender casting under a grant speaks on (the web app's google-cast.ts). */
export const castNamespace = "urn:x-cast:org.orpheum.cast";

/**
 * What a sender casting under a grant hands the receiver: the grant, its core's reach, and whether
 * the receiver shows its log on screen (showsLog: the sender's person shows debug tools and ticked
 * Show cast log). A sender that says nothing of the log, an older one, has it hidden. A Watch
 * Together guest by link's sender hands the dynamic range their browser keeps for a Chromecast of
 * this name too (D598 §3); none said, the film's own.
 */
export interface GuestRequest {
  readonly grant: string;
  readonly reach: CoreReach;
  readonly showsLog: boolean;
  readonly soundRangeMode?: PlayerSoundRangeMode | undefined;
}

/** A sender's message as a cast under a grant, or undefined for anything else. */
export function guestRequestOf(message: unknown): GuestRequest | undefined {
  if (typeof message !== "object" || message === null) {
    return undefined;
  }
  const type: unknown = Reflect.get(message, "type");
  const grant: unknown = Reflect.get(message, "grant");
  const reach = coreReachOf(Reflect.get(message, "reach"));
  const showsLog = Reflect.get(message, "showsLog") === true;
  const soundRangeMode = playerSoundRangeModeIn(Reflect.get(message, "soundRangeMode"));
  return type === "guest" && typeof grant === "string" && grant !== "" && reach !== undefined
    ? { grant, reach, showsLog, ...(soundRangeMode === undefined ? {} : { soundRangeMode }) }
    : undefined;
}

/**
 * What the receiver answers the sender: the device it is now, or why it could not become it, or,
 * ready already, why its cast ended. code says the core refused the receiver for its version, before
 * it was ready or after (D675 §9): the sender says casting stopped; a sender that knows no code reads
 * a failure as before, and after ready nothing, the session's end being a plain end.
 */
export type GuestAnswer =
  | { readonly type: "ready"; readonly deviceId: number }
  | {
      readonly type: "failed";
      readonly reason: string;
      readonly code?: typeof versionStopCode | undefined;
    };

/** A failed answer's code: the core refused the receiver for its version (D675 §9). */
const versionStopCode = "versionMismatch";

/**
 * How long the receiver waits for its cast's end to reach the core before it tells its sender anyway,
 * refused for its version: its last report's wait and the end's own answer; taken by another sender,
 * before it closes its way to that core all the same (D804); and, stopped by the Cast platform's Stop,
 * before it goes home (D851 §2).
 */
const endDeliveredWithinMs = 5000;

/**
 * How long the receiver stays after it answers its sender that the core refused it, before the TV
 * goes home: CAF says nothing of a message's delivery, and its stop ends the channel the answer goes
 * on (the device walk of 2026-12-11: no answer reached the phone). A sender done with the device
 * meanwhile sends it home sooner (regular-cast.ts).
 */
const answerHeardWithinMs = 1000;

/**
 * Ends a cast the core refused for its version (D675 §9): tells the sender why, whether it answered
 * ready or not, and, answerHeardWithinMs after, sends the TV home, idle, as no cast of this
 * receiver's version can go on.
 */
function endForVersion(steps: GuestSteps, reason: string): void {
  steps.answer({ type: "failed", reason, code: versionStopCode });
  void (steps.waitMs ?? waitMs)(answerHeardWithinMs).then(() => {
    steps.goHome();
  });
}

/**
 * A cast's stopping (castAsGuest): why, takenByAnother, where its receiver takes another sender's cast
 * in its place, which ends this one at the core first (D804); stopped, where the Cast platform's Stop
 * ends it, at the core first as its remote's stop would (D851 §2); none, where the cast is over or its
 * sender is done with it. Answers once its end has reached the core or been given up, at once where
 * it ends none there.
 */
export type StopsCast = (why?: "takenByAnother" | "stopped") => Promise<void>;

/** What a cast under a grant needs. */
export interface GuestSteps {
  /**
   * Reaches the sender's core, its offers proven by the grant until traded() holds the session the
   * trade gave, and by that session after (the owner, 2026-11-12).
   */
  readonly reach: (traded: () => HeldSession | undefined) => Promise<Reached>;
  readonly video: HTMLVideoElement;
  readonly note: (line: string) => void;
  readonly answer: (message: GuestAnswer) => void;
  /**
   * Sends the receiver home, CAF's stop, the TV back on its own screen: a Watch Together guest's
   * part ended, the guest removed or the session over (D518 §2, as at D389's end).
   */
  readonly goHome: () => void;
  /**
   * Told once the cast it took is over by the core's word, its device refused: it takes no cast then,
   * and a sender's `done` naming no device sends it home (regular-cast.ts, D661).
   */
  readonly onOver?: (() => void) | undefined;
  /** Told each film's decision as it starts, for CAF's media session to name it (D851 §3). */
  readonly onFilm?: ((decision: PlaybackDecision) => void) | undefined;
  /** Told the moves of each film of a regular cast, for the Cast platform's ⏮ and ⏭ (D858). */
  readonly onMoves?: ((moves: FilmMoves) => void) | undefined;
  /** Waits ms: the clock's, or a test's. */
  readonly waitMs?: ((ms: number) => Promise<void>) | undefined;
}

/**
 * Reaches the core request names through its discovery, as reachThrough does, its first offer
 * proven by the grant (targetOfGuestGrant).
 */
export function reachOfGrant(
  request: GuestRequest,
  note: (line: string) => void,
): GuestSteps["reach"] {
  const { reach, grant } = request;
  const core = { coreId: reach.coreId, fingerprint: reach.fingerprint };
  return async (traded) =>
    await reachThrough(
      reach,
      (client) => targetOfGuestGrant(client, { core, grant, senderLocator: reach.locator }, traded),
      note,
    );
}

/**
 * Takes the cast request's grant is for: reaches the core, trades the grant, connects as the device
 * the trade made, and once the core has welcomed it answers the sender which device it is, taking
 * the cast handed to it. Returns its
 * stopping, or undefined where it failed, which it answers too. Nothing is kept in storage.
 */
export async function castAsGuest(
  request: GuestRequest,
  steps: GuestSteps,
): Promise<StopsCast | undefined> {
  const { note } = steps;
  let traded: HeldSession | undefined;
  let reached: Reached | undefined;
  try {
    note("casting under a grant: reaching the sender's core");
    reached = await steps.reach(() => traded);
    const api = createApi({ getToken: () => traded?.token, fetch: reached.fetch });
    const session = dataOrThrow(
      await api.POST("/guest-receivers", { body: { grant: request.grant } }),
    );
    const core = { coreId: request.reach.coreId, fingerprint: request.reach.fingerprint };
    if (session.membershipCredential !== undefined) {
      // Its later offers are proven by the membership's credential, under its own locator.
      traded = { core, token: session.membershipCredential, locator: session.locator };
      const credential = session.membershipCredential;
      return takeGuestsPart(
        { api, credential, reached, soundRangeMode: request.soundRangeMode },
        steps,
      );
    }
    const { token, deviceId } = session;
    if (token === undefined || deviceId === undefined) {
      throw new Error("the trade answered neither a session nor a membership");
    }
    traded = { core, token, locator: session.locator };
    return takePersonsDevice({ api, token, deviceId, reached }, steps);
  } catch (cause) {
    reached?.close();
    reportFailure(cause, "Orpheum: could not cast under the grant");
    note(`could not cast under the grant: ${failureText(cause)}`);
    steps.answer({ type: "failed", reason: failureText(cause) });
    return undefined;
  }
}

/** What a traded grant gave the receiver to act by, on its way to the sender's core. */
interface TradedWay {
  readonly api: Api;
  readonly reached: Reached;
}

/**
 * Takes the device of the grant's person the trade made, connecting as it: answers the sender ready
 * once the core has welcomed its live connection, failed where the core refuses it first. Returns
 * its stopping.
 */
function takePersonsDevice(
  way: TradedWay & { readonly token: string; readonly deviceId: number },
  steps: GuestSteps,
): StopsCast {
  const { deviceId, reached } = way;
  steps.note(`traded the grant: device ${String(deviceId)}`);
  let isAnswered = false;
  let isEndingForVersion = false;
  const device = new CastDevice({
    api: way.api,
    token: way.token,
    reached,
    video: steps.video,
    note: steps.note,
    onFilm: steps.onFilm,
    onMoves: steps.onMoves,
    // Refused once its cast ends: the guest's device is removed then (D465 §2); refused before
    // it was ever welcomed, the sender is told it failed.
    onRefused: (reason) => {
      if (reason === versionStopCode) {
        if (isEndingForVersion) {
          return;
        }
        isEndingForVersion = true;
        isAnswered = true;
        // Its cast ended at the core first, its film's place reported and told with the end, so the
        // sender is told by the core at once, why and where, and takes the film back from there
        // (the owner, 2026-12-11); then, the end delivered or given up after endDeliveredWithinMs,
        // the sender is told why on the Cast channel too, and the TV goes home.
        const wait = steps.waitMs ?? waitMs;
        void Promise.race([
          device.endAtCore("receiverRefusedForVersion"),
          wait(endDeliveredWithinMs),
        ]).finally(() => {
          void stop();
          endForVersion(steps, "the core refused the receiver for its version");
        });
        return;
      }
      if (!isAnswered) {
        isAnswered = true;
        steps.answer({ type: "failed", reason: "the core refused the device's live connection" });
      }
      void stop();
      steps.onOver?.();
    },
    // Ready once the core has welcomed its live connection, not at the trade: the sender's cast
    // to it is refused while it is not yet one of its person's devices connected now.
    onConnected: () => {
      if (!isAnswered) {
        isAnswered = true;
        steps.answer({ type: "ready", deviceId });
      }
    },
  });
  // Its failures go to the core's log by its session, as a page's do (D590 §4).
  const stopReports = reportFailuresThrough(way.api);
  const stopDevice = device.start();
  const stop = stoppingOf(device, { stopDevice, stopReports, reached, waitMs: steps.waitMs });
  return stop;
}

/**
 * The stopping of device, taken by a traded grant: its film let go of, its live connection and its
 * failures' reports stopped, its way to the core closed. Taken by another sender, it ends device's
 * cast at the core first (D804), its place read and its end asked before its film is let go of, and
 * keeps its way to the core open until that end is answered or endDeliveredWithinMs passes: the new
 * cast, reaching its core its own way, waits on none of it.
 */
function stoppingOf(
  device: CastDevice,
  parts: {
    readonly stopDevice: () => void;
    readonly stopReports: () => void;
    readonly reached: Reached;
    readonly waitMs: GuestSteps["waitMs"];
  },
): StopsCast {
  let isStopped = false;
  const closes = (): void => {
    parts.stopReports();
    parts.reached.close();
  };
  return async (why) => {
    if (isStopped) {
      return;
    }
    isStopped = true;
    const ended =
      why === undefined
        ? undefined
        : device.endAtCore(why === "takenByAnother" ? "receiverTakenByAnother" : "stopped");
    parts.stopDevice();
    if (ended === undefined) {
      closes();
      return;
    }
    const wait = parts.waitMs ?? waitMs;
    await Promise.race([ended, wait(endDeliveredWithinMs)]).finally(closes);
  };
}

/**
 * Takes the part of the Watch Together guest whose grant was traded, by their membership's
 * credential (D518 §1): answers the sender ready once the session welcomes it, failed where its part
 * ends before, and goes home as its part ends after (D518 §2). Returns the letting go of it.
 */
function takeGuestsPart(
  way: TradedWay & {
    readonly credential: string;
    readonly soundRangeMode: PlayerSoundRangeMode | undefined;
  },
  steps: GuestSteps,
): StopsCast {
  const { api, credential, reached, soundRangeMode } = way;
  const { note } = steps;
  note("traded the grant: taking a Watch Together guest's part");
  let isAnswered = false;
  let isStopped = false;
  let stopPart: () => void = () => undefined;
  // Its failures go to the core's log by the guest's membership, as a guest reports by the grant it
  // holds (D590 §3).
  const stopReports = reportFailuresThrough(api);
  // A guest's part is no cast of its own to end at the core: its stopping ends nothing there.
  const stop = (): Promise<void> => {
    if (!isStopped) {
      isStopped = true;
      stopPart();
      stopReports();
      reached.close();
    }
    return Promise.resolve();
  };
  const part = new GuestPart({
    api,
    credential,
    reached,
    video: steps.video,
    note,
    soundRangeMode,
    onFilm: steps.onFilm,
    onWelcomed: (deviceId) => {
      if (!isAnswered) {
        isAnswered = true;
        steps.answer({ type: "ready", deviceId });
      }
    },
    onEnded: (reason) => {
      void stop();
      if (reason === versionStopCode) {
        isAnswered = true;
        endForVersion(steps, "the core refused the guest's part for its version");
        return;
      }
      if (isAnswered) {
        steps.goHome();
      } else {
        isAnswered = true;
        steps.answer({ type: "failed", reason: `the guest's part ended: ${reason}` });
      }
    },
  });
  stopPart = part.start();
  return stop;
}
