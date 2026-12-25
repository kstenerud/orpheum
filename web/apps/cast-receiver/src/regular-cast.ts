// SPDX-License-Identifier: MPL-2.0

import type { MediaSessionTold } from "./caf.ts";
import {
  castAsGuest,
  guestRequestOf,
  reachOfGrant,
  type GuestAnswer,
  type StopsCast,
} from "./guest.ts";
import type { ReceiverLog } from "./log.ts";

/**
 * The receiver's regular cast (D555 §3): a launch on `urn:x-cast:org.orpheum.cast` from the app's
 * regular pages, under a grant for that cast (guest.ts, D465 §2), taken in place of any cast it
 * takes now, its log shown where the sender says so. A sender finished with its Cast session says
 * `done`, naming the device it was answered ready as, and leaves without stopping the application:
 * the receiver alone knows whom it serves, so it alone decides whether the application stops (D661).
 * Its guest's part ended by the core, it leaves its stopping to its sender's page for
 * leavesItsStopToItsSenderMs, then stops itself (D686 §3).
 */
export class RegularCasts {
  /** The cast it takes now, while it takes one: its stopping. */
  private stopCast: StopsCast | undefined;
  /** The cast it takes now, while it takes one: the device it serves, once it answered ready as one. */
  private taking: Taking | undefined;
  /**
   * Told each film of a cast it takes as it starts, for CAF's media session to name it (D851 §3), and
   * its moves, for the Cast platform's ⏮ and ⏭ (D858).
   */
  private mediaSession: MediaSessionTold | undefined;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly log: ReceiverLog,
    /** How it takes a cast: castAsGuest, or a test's. */
    private readonly take: typeof castAsGuest = castAsGuest,
  ) {}

  /** Tells mediaSession each film of the casts it takes from now on, and its moves (D851 §3, D858). */
  tellsMediaSession(mediaSession: MediaSessionTold): void {
    this.mediaSession = mediaSession;
  }

  /**
   * Takes the cast a sender's launch message asks for, in place of any it takes now, which it ends at
   * the core as taken by another (D804), answering the sender by answer; or hears a sender done with its device (done). goHome stops the application,
   * the TV back on its own screen: a Watch Together guest's part it took ended (D518 §2), or the
   * sender of the cast it takes is done with it.
   */
  heard(message: unknown, answer: (message: GuestAnswer) => void, goHome: () => void): void {
    const { log } = this;
    if (isDone(message)) {
      this.done(message, goHome);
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
    // The cast it takes now ends at the core as it is taken over, its sender told at once (D804);
    // that end in flight, the new cast starts at once.
    void this.stopCast?.("takenByAnother");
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
        // Its sender's page stops the application itself where the core told it to (D686 §2), and
        // only a stop the page asks for removes the entry Chrome keeps for the page's session: a
        // receiver gone home first would have that stop fail, so it gives the page's stop this long.
        log.note("the guest's part ended: going home unless its sender stops the receiver first");
        this.over(taking);
        this.goHomeUnlessStoppedFirst(goHome);
      },
      onOver: () => {
        this.over(taking);
      },
      onFilm: this.mediaSession?.names,
      onMoves: this.mediaSession?.moves,
    }).then((stop) => {
      this.stopCast = stop;
    });
  }

  /**
   * The Cast platform's Stop (CAF's STOP: Android's cast notification, the Google Home app, the
   * television's own controls, the Assistant) ends the cast it takes at once, at the core as a stop
   * on its remote would, its sender told; then, that end answered or given up, goHome stops the
   * application (D851 §2). Taking none, it goes home at once.
   */
  stopped(goHome: () => void): void {
    const stop = this.stopCast;
    this.stopCast = undefined;
    this.taking = undefined;
    this.log.note(
      `the Cast platform's Stop: ${stop === undefined ? "it takes no cast" : "ending its cast"}, going home`,
    );
    if (stop === undefined) {
      goHome();
      return;
    }
    void stop("stopped").finally(goHome);
  }

  /**
   * A sender is done with the device message names (D661): the application stops where that is the
   * device it serves, or it takes no cast; it stays where it takes another's cast, or the sender, not
   * knowing whom it stops, names none.
   */
  private done(message: object, goHome: () => void): void {
    const named: unknown = Reflect.get(message, "deviceId");
    const deviceId = typeof named === "number" ? named : undefined;
    const said =
      deviceId === undefined
        ? "a sender is done"
        : `a sender is done with device ${String(deviceId)}`;
    const { taking } = this;
    if (taking === undefined || (deviceId !== undefined && taking.deviceId === deviceId)) {
      this.log.note(
        `${said}: ${taking === undefined ? "it takes no cast" : "the device it serves"}, going home`,
      );
      void this.stopCast?.();
      this.stopCast = undefined;
      this.taking = undefined;
      goHome();
      return;
    }
    const serves =
      taking.deviceId === undefined ? "a cast not ready yet" : `device ${String(taking.deviceId)}`;
    this.log.note(`${said}: it serves ${serves}, staying`);
  }

  /**
   * Has the application stop by goHome leavesItsStopToItsSenderMs from now, its guest's part ended:
   * the stop of its sender's page ends the receiver first, and with it the wait (D686 §3). A receiver
   * that takes a cast by then stays (D661 §2); a `done` meanwhile stops it at once.
   */
  private goHomeUnlessStoppedFirst(goHome: () => void): void {
    setTimeout(() => {
      if (this.taking !== undefined) {
        this.log.note("no sender stopped the receiver, which takes a cast now: staying");
        return;
      }
      this.log.note("no sender stopped the receiver: going home");
      goHome();
    }, leavesItsStopToItsSenderMs);
  }

  /** The cast taking is over (it failed, or the core ended it): no cast is taken, unless a newer one. */
  private over(taking: Taking): void {
    if (this.taking === taking) {
      this.taking = undefined;
    }
  }
}

/**
 * How long the receiver, its guest's part ended, leaves its stopping to its sender's page before it
 * stops itself (D686 §3): the page stops it within the moment where the core told it to, and a page
 * that was told nothing, or is gone, never does.
 */
export const leavesItsStopToItsSenderMs = 2000;

/** A cast the receiver takes: the device it serves, once it answered the sender ready as one. */
interface Taking {
  deviceId: number | undefined;
}

/** Whether message is a sender's `done` (D661). */
function isDone(message: unknown): message is object {
  return typeof message === "object" && message !== null && Reflect.get(message, "type") === "done";
}
