// SPDX-License-Identifier: MPL-2.0

import { voiceLossClear, voiceLossStepsDown } from "./together-voice-codec.ts";

/**
 * A device's own judgement of its link, which it tells its session, poor or fine (D740 §10): from its
 * voice calls' loss and round trip and its film's stalls, which only it can measure. Everyone's roster
 * then marks its person's chip, and its own person alone is told.
 */
export type Link = "fine" | "poor";

/**
 * What one look at the link saw: "bad", past the line where a call breaks up or a film stops; "clear",
 * well inside it; "unclear", between the two, which moves the judgement neither way. The gap between
 * the lines is the hysteresis that keeps a link on the edge from turning poor and fine by turns.
 */
export type LinkLook = "bad" | "unclear" | "clear";

/** How often a device looks at its link: often enough that a call breaking up is said within ~10 s. */
export const linkLookEveryMs = 5000;

/** How often a device's film is seen stalled or not, a second at a time of each look's five. */
export const stallSeenEveryMs = 1000;

/**
 * How many bad looks in a row turn a fine link poor: two, ~10 s, so a moment's burst (a microwave, a
 * lift) is never said, and a link that keeps breaking up is said while the person still wonders why.
 */
const linkTurnsPoorAfterLooks = 2;

/**
 * How many clear looks in a row turn a poor link fine again: four, ~20 s, twice as long as turning
 * poor, as voice's bitrate waits voiceClearForMs before it steps up again on a link that cleared.
 */
const linkTurnsFineAfterLooks = 4;

/**
 * The share of a call's packets lost that is bad: 5%, where voice steps its bitrate down (D737 §1),
 * as Opus's in-band FEC and RED hide less than that and no more.
 */
const linkLossBad: number = voiceLossStepsDown;

/** The share of packets lost that is clear: 2%, where voice's bitrate counts a link clear again. */
const linkLossClear: number = voiceLossClear;

/**
 * The round trip that is bad: 500 ms, a mouth-to-ear delay of ~250 ms each way, past the 150 ms that
 * ITU-T G.114 keeps a conversation comfortable within, where two people start to talk over each other.
 */
const linkRoundTripBadMs = 500;

/** The round trip that is clear: 300 ms, ~150 ms each way, G.114's comfortable conversation. */
const linkRoundTripClearMs = 300;

/**
 * How many seconds of a look's five the film must have stalled for the look to be bad: two, so the
 * moment a follower takes to seek back onto its group's position is never a stall, and a film that
 * stops again and again, or for long, is.
 */
const linkStalledSecondsBad = 2;

/** How a call looks: its share of packets lost, either way, and its round trip; 0 where unmeasured. */
export function callLookOf(lossShare: number, roundTripMs: number): LinkLook {
  if (lossShare >= linkLossBad || roundTripMs >= linkRoundTripBadMs) {
    return "bad";
  }
  return lossShare < linkLossClear && roundTripMs < linkRoundTripClearMs ? "clear" : "unclear";
}

/** How a film looks, by how many seconds of a look it stalled: none clear, a moment unclear. */
export function filmLookOf(stalledSeconds: number): LinkLook {
  if (stalledSeconds >= linkStalledSecondsBad) {
    return "bad";
  }
  return stalledSeconds === 0 ? "clear" : "unclear";
}

/** The packets a call had received and lost since it began, its receiver's counts. */
export interface CallPackets {
  readonly packetsReceived: number;
  readonly packetsLost: number;
}

/**
 * The share of packets lost between two of a call's counts, before and now: 0 where nothing came, or
 * the counts went back (a new call). Received packets never lost again count late arrivals that were
 * counted lost before, which is why lost may fall.
 */
export function lostShareBetween(before: CallPackets | undefined, now: CallPackets): number {
  const lost = now.packetsLost - (before?.packetsLost ?? 0);
  const received = now.packetsReceived - (before?.packetsReceived ?? 0);
  return received <= 0 || lost <= 0 ? 0 : lost / (lost + received);
}

/**
 * How a device with several calls looks: its best call's look, as a link of its own that is poor breaks
 * up every call, and one partner's poor link only theirs. No call is no evidence: clear.
 */
export function bestLookOf(looks: readonly LinkLook[]): LinkLook {
  if (looks.length === 0 || looks.includes("clear")) {
    return "clear";
  }
  return looks.includes("unclear") ? "unclear" : "bad";
}

/**
 * Judges a link from its looks, with hysteresis: fine until linkTurnsPoorAfterLooks bad ones in a row,
 * then poor until linkTurnsFineAfterLooks clear ones in a row; an unclear look breaks either run.
 */
export class LinkJudge {
  #link: Link = "fine";
  #badInARow = 0;
  #clearInARow = 0;

  /** The judgement now. */
  link(): Link {
    return this.#link;
  }

  /** Takes one look and says the judgement after it. */
  look(look: LinkLook): Link {
    this.#badInARow = look === "bad" ? this.#badInARow + 1 : 0;
    this.#clearInARow = look === "clear" ? this.#clearInARow + 1 : 0;
    if (this.#link === "fine" && this.#badInARow >= linkTurnsPoorAfterLooks) {
      this.#link = "poor";
    } else if (this.#link === "poor" && this.#clearInARow >= linkTurnsFineAfterLooks) {
      this.#link = "fine";
    }
    return this.#link;
  }
}

/** What a device sees of its film each second: its player's state, and its group's. */
export interface FilmSeen {
  readonly player:
    | { readonly fileId: number; readonly isPlaying: boolean; readonly isBuffering: boolean }
    | undefined;
  readonly group: { readonly state: string; readonly fileId: number } | undefined;
}

/**
 * Judges a device's link from its film's stalls (D740 §10), seen a second at a time: stalled where its
 * player buffers the film its group plays, once it has played it, so its first load and a group that
 * waits are no stall. Each linkLookEveryMs of seconds makes one look, by filmLookOf.
 */
class FilmLinkWatch {
  readonly #judge = new LinkJudge();
  #stalledSeconds = 0;
  #secondsSeen = 0;
  /**
   * The film its player was last seen playing, whose stalls alone count: never its first load's, nor
   * its load once more after its player went or played no film, its film cast (tellsNoFilmHere).
   */
  #playedFileId = 0;

  /** The judgement now. */
  link(): Link {
    return this.#judge.link();
  }

  /** Sees one second of its film; true where that second ended a look. */
  see(seen: FilmSeen): boolean {
    const { player } = seen;
    // Its film gone, to a cast's receiver (fileId 0) or with its player, the load that brings it back
    // is a first again: kept, its film loading after the cast's end counted a stall (the owner, staging,
    // 2026-12-22).
    if (player?.fileId !== this.#playedFileId) {
      this.#playedFileId = 0;
    }
    if (player?.isPlaying === true && !player.isBuffering) {
      this.#playedFileId = player.fileId;
    }
    this.#stalledSeconds += this.#isStalled(seen) ? 1 : 0;
    this.#secondsSeen += 1;
    if (this.#secondsSeen * stallSeenEveryMs < linkLookEveryMs) {
      return false;
    }
    this.#judge.look(filmLookOf(this.#stalledSeconds));
    this.#stalledSeconds = 0;
    this.#secondsSeen = 0;
    return true;
  }

  #isStalled({ player, group }: FilmSeen): boolean {
    return (
      player?.isBuffering === true &&
      player.fileId !== 0 &&
      player.fileId === this.#playedFileId &&
      group?.state === "playing" &&
      group.fileId === player.fileId
    );
  }
}

/**
 * A connection that tells its session its own judgement of its link, poor or fine (D740 §10), which
 * everyone's roster shows: its film's stalls it judges itself, from its player; a measure only its
 * page has, voice's calls on voice's own connection, it is told.
 */
export interface TellsLink {
  /** Says, from now on, how another measure judges this device's link; the worse of it and the film's goes. */
  readonly setLink: (link: Link) => void;
}

/**
 * What a connection says of its link (TellsLink): poor where its film's stalls (FilmLinkWatch) or the
 * measure it is told judge it so, said by send only as it changes. send says whether it was sent.
 */
export class LinkSaying {
  readonly #film = new FilmLinkWatch();
  #told: Link = "fine";
  /** The link said last: a new device to the server is fine until it says otherwise. */
  #said: Link = "fine";
  readonly #send: (link: Link) => boolean;
  readonly #seeFilm: () => FilmSeen;

  constructor(send: (link: Link) => boolean, seeFilm: () => FilmSeen) {
    this.#send = send;
    this.#seeFilm = seeFilm;
  }

  /** Takes another measure's judgement (TellsLink.setLink). */
  readonly tell = (link: Link): void => {
    this.#told = link;
    this.#say();
  };

  /** Sees its film for a second, every stallSeenEveryMs. */
  readonly seeStall = (): void => {
    if (this.#film.see(this.#seeFilm())) {
      this.#say();
    }
  };

  /** Says the link anew to a server that has just welcomed it, which counts it fine. */
  welcomed(): void {
    this.#said = "fine";
    this.#say();
  }

  #say(): void {
    const link = this.#film.link() === "poor" || this.#told === "poor" ? "poor" : "fine";
    if (link !== this.#said && this.#send(link)) {
      this.#said = link;
    }
  }
}

/** What a look at a call measures: its packets, its partner's report of its own lost, its round trip. */
interface CallMeasure extends CallPackets {
  readonly sentLossShare: number;
  readonly roundTripMs: number;
}

/** A call a look can measure. */
export interface MeasuredCall {
  readonly measure: () => Promise<CallMeasure>;
}

/**
 * Judges a device's link from its voice calls (D740 §10): each call by the share of packets lost since
 * its last look, either way, and its round trip; the device by its best call (bestLookOf). A call that
 * cannot say is no evidence either way.
 */
export class CallsLinkJudge {
  readonly #judge = new LinkJudge();
  /** What each call had received and lost at its last look, so each look sees its own share. */
  readonly #looked = new WeakMap<MeasuredCall, CallPackets>();

  /** Looks at the calls once, and says the judgement after it. */
  async look(calls: readonly MeasuredCall[]): Promise<Link> {
    const measured = await Promise.all(
      calls.map((call) =>
        call.measure().then(
          (stats): LinkLook => {
            const lostShare = lostShareBetween(this.#looked.get(call), stats);
            this.#looked.set(call, stats);
            return callLookOf(Math.max(lostShare, stats.sentLossShare), stats.roundTripMs);
          },
          () => undefined,
        ),
      ),
    );
    return this.#judge.look(bestLookOf(measured.filter((look) => look !== undefined)));
  }
}

/**
 * Looks at the calls callsNow gives every linkLookEveryMs, a judge of its own judging them, and tells
 * connection each judgement (it says only a change); returns what stops it.
 */
export function watchCallsLink(
  callsNow: () => readonly MeasuredCall[],
  connection: TellsLink,
): () => void {
  const judge = new CallsLinkJudge();
  const looking = setInterval(() => {
    void judge.look(callsNow()).then(connection.setLink);
  }, linkLookEveryMs);
  return () => {
    clearInterval(looking);
  };
}
