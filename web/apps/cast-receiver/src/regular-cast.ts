// SPDX-License-Identifier: MPL-2.0

import { castAsGuest, guestRequestOf, reachOfGrant, type GuestAnswer } from "./guest.ts";
import type { ReceiverLog } from "./log.ts";

/**
 * The receiver's regular cast (D555 §3): a launch on `urn:x-cast:org.orpheum.cast` from the app's
 * regular pages, under a grant for that cast (guest.ts, D465 §2), taken in place of any cast it
 * takes now, its log shown where the sender says so. A sender finished with its Cast session says
 * `done`, naming the device it was answered ready as, and leaves without stopping the application:
 * the receiver alone knows whom it serves, so it alone decides whether the application stops (D661).
 * Where it would stop, it asks that sender to stop it (`stopMe`), since only a stop a page asks for
 * removes the entry Chrome keeps for the page's session, and stops itself if no sender did within
 * stopsItselfAfterMs (D685).
 */
export class RegularCasts {
  /** The cast it takes now, while it takes one: its stopping. */
  private stopCast: (() => void) | undefined;
  /** The cast it takes now, while it takes one: the device it serves, once it answered ready as one. */
  private taking: Taking | undefined;
  /** Whether its own stop is already timed, a sender asked to stop it at a `done` (D685 §1). */
  private isStoppingItself = false;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly log: ReceiverLog,
    /** How it takes a cast: castAsGuest, or a test's. */
    private readonly take: typeof castAsGuest = castAsGuest,
  ) {}

  /**
   * Takes the cast a sender's launch message asks for, in place of any it takes now, answering the
   * sender by answer; or hears a sender done with its device (done), answering it `stopMe` where it
   * would stop. goHome stops the application, the TV back on its own screen: a Watch Together
   * guest's part it took ended (D518 §2), or the sender of the cast it takes is done with it and did
   * not stop it within stopsItselfAfterMs of being asked (D685).
   */
  heard(message: unknown, answer: (message: ReceiverAnswer) => void, goHome: () => void): void {
    const { log } = this;
    if (isDone(message)) {
      this.done(message, answer, goHome);
      return;
    }
    const request = guestRequestOf(message);
    if (request === undefined) {
      log.note(`a cast it does not know: ${JSON.stringify(message).slice(0, 200)}`);
      return;
    }
    if (request.showsLog) {
      log.showLog();
    }
    this.stopCast?.();
    this.stopCast = undefined;
    const taking: Taking = { deviceId: undefined };
    this.taking = taking;
    const note = (line: string): void => {
      log.note(line);
    };
    void this.take(request, {
      reach: reachOfGrant(request, note),
      video: this.video,
      note,
      answer: (said) => {
        if (said.type === "ready") {
          taking.deviceId = said.deviceId;
        } else {
          this.over(taking);
        }
        answer(said);
      },
      goHome: () => {
        // Asked of its sender first, as at a done (D685 §1): the core ends the part of a cast its
        // sender stopped sooner than that sender's page can stop the receiver, and a receiver
        // stopping itself leaves Chrome holding the page's session.
        log.note("the guest's part ended: asking its sender to stop the receiver");
        this.over(taking);
        if (taking.deviceId !== undefined) {
          answer({ type: "stopMe", deviceId: taking.deviceId });
        }
        this.stopItselfLater(goHome);
      },
      onOver: () => {
        this.over(taking);
      },
    }).then((stop) => {
      this.stopCast = stop;
    });
  }

  /**
   * A sender is done with the device message names (D661): where that is the device it serves, or it
   * takes no cast, its cast stops at once, it answers `stopMe` naming that device (none, where the
   * sender named none), and the application stops stopsItselfAfterMs later unless a sender stopped
   * it first (D685 §1). It stays, answering nothing, where it takes another's cast, or where the
   * sender, not knowing whom it stops, names none.
   */
  private done(
    message: object,
    answer: (message: ReceiverAnswer) => void,
    goHome: () => void,
  ): void {
    const named: unknown = Reflect.get(message, "deviceId");
    const deviceId = typeof named === "number" ? named : undefined;
    const said =
      deviceId === undefined
        ? "a sender is done"
        : `a sender is done with device ${String(deviceId)}`;
    const { taking } = this;
    if (taking === undefined || (deviceId !== undefined && taking.deviceId === deviceId)) {
      this.log.note(
        `${said}: ${taking === undefined ? "it takes no cast" : "the device it serves"}, asking it to stop the receiver`,
      );
      this.stopCast?.();
      this.stopCast = undefined;
      this.taking = undefined;
      answer(deviceId === undefined ? { type: "stopMe" } : { type: "stopMe", deviceId });
      this.stopItselfLater(goHome);
      return;
    }
    const serves =
      taking.deviceId === undefined ? "a cast not ready yet" : `device ${String(taking.deviceId)}`;
    this.log.note(`${said}: it serves ${serves}, staying`);
  }

  /**
   * Has the application stop by goHome stopsItselfAfterMs from now, once however many senders were
   * asked to stop it: a sender's stop first ends the receiver, and with it the wait (D685 §1). A
   * receiver that takes a cast by then stays (D661 §2).
   */
  private stopItselfLater(goHome: () => void): void {
    if (this.isStoppingItself) {
      return;
    }
    this.isStoppingItself = true;
    setTimeout(() => {
      this.isStoppingItself = false;
      if (this.taking !== undefined) {
        // A cast came meanwhile: stopping now would end it, and it stays as for any cast it takes.
        this.log.note("no sender stopped the receiver, which takes a cast now: staying");
        return;
      }
      this.log.note("no sender stopped the receiver: going home");
      goHome();
    }, stopsItselfAfterMs);
  }

  /** The cast taking is over (it failed, or the core ended it): no cast is taken, unless a newer one. */
  private over(taking: Taking): void {
    if (this.taking === taking) {
      this.taking = undefined;
    }
  }
}

/**
 * How long the receiver waits, having asked a sender done with it to stop it, before it stops itself
 * (D685 §1): the sender's own stop is what removes the entry Chrome keeps for its session, and a
 * sender from before D685 never stops it (§3).
 */
export const stopsItselfAfterMs = 2000;

/**
 * What the receiver says to its senders on the cast's namespace: a cast's answer, or `stopMe`, asking
 * the sender done with deviceId (or, naming none, any sender done) to stop it (D685).
 */
export type ReceiverAnswer = GuestAnswer | { readonly type: "stopMe"; readonly deviceId?: number };

/** A cast the receiver takes: the device it serves, once it answered the sender ready as one. */
interface Taking {
  deviceId: number | undefined;
}

/** Whether message is a sender's `done` (D661). */
function isDone(message: unknown): message is object {
  return typeof message === "object" && message !== null && Reflect.get(message, "type") === "done";
}
