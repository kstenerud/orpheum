// SPDX-License-Identifier: MPL-2.0

/**
 * Where the tab's film plays, its output (the session's state model, D752; D756): on this device, being
 * handed over to another screen, or on another screen, and how it moves between them. Pure: the
 * session store (session-store.ts) holds it, feeds it the server's word and runs its hand-over's
 * clock; this file says only what each change makes of it.
 */

import type { CastSending } from "@orpheum/sdk/live-connection";

/**
 * How long a hand-over waits for its screen to take the cast before it gives up, in milliseconds,
 * the film playing on here meanwhile: a receiver takes it at once, a round trip after it is handed
 * (D468 §1), but one whose page went away takes nothing; the sender then ends the cast as unanswered
 * itself, at 30 s (D752 §12), well inside the core's own end of it (CastUnansweredAfter). A justified
 * constant.
 */
export const castTakenWithinMs = 30_000;

/**
 * Where a film another screen played comes back to this device from: where the screen last said it
 * stood (undefined where it said nothing), paused there or not, and whether the person took it back
 * from the screen as they watched it (D633).
 */
export interface PlayedBack {
  readonly positionMs: number | undefined;
  readonly isPaused: boolean;
  readonly isTakenBack: boolean;
}

/** Why a hand-over ended with the film still here: the screen's no, the session's other end, no answer by castTakenWithinMs, or the server losing the cast. */
export type HandOverEnd = "declined" | "ended" | "unanswered" | "lost";

/** Where the film plays now. */
type OutputWhere =
  | { readonly kind: "here" }
  /**
   * Still here, as the screen named is asked to take the cast castId (D752 §12): isSeen once the server
   * has said this device sends it, so its saying no more is a loss. Asked at startedMonoMs, on the
   * device's monotonic clock (monotonicMs), so its card counts down what is left of
   * castTakenWithinMs; the film sent from sentFromPositionMs, undefined where it was sent to resume
   * at its place.
   */
  | {
      readonly kind: "handingOver";
      readonly castId: number;
      readonly name: string;
      readonly isSeen: boolean;
      readonly startedMonoMs: number;
      readonly sentFromPositionMs: number | undefined;
    }
  /**
   * On another screen, the cast as the server last said it; isOver once the server no longer says it,
   * held so until the page that shows it says where the film goes (a remote's Play here).
   */
  | { readonly kind: "another"; readonly cast: CastSending; readonly isOver: boolean };

/** The output, and what came before it that a reader needs. */
export interface SessionOutput {
  readonly where: OutputWhere;
  /** How many times a film came back here from another screen: a new one plays from `back`. */
  readonly round: number;
  /** Where the last film to come back here played from; undefined before any did. */
  readonly back: PlayedBack | undefined;
  /** The last cast the output left, which the server saying it again does not bring back. */
  readonly leftCastId: number | undefined;
  /** How the last hand-over ended with the film still here, for its card; undefined for none, or cancelled. */
  readonly ended:
    { readonly castId: number; readonly name: string; readonly reason: HandOverEnd } | undefined;
}

/** The output of a tab that has played nothing elsewhere. */
export const outputHere: SessionOutput = {
  where: { kind: "here" },
  round: 0,
  back: undefined,
  leftCastId: undefined,
  ended: undefined,
};

/** What moves the output. */
export type OutputChange =
  /**
   * The server's word on the cast this device sends, or none; isHeld, a page shows the cast now on
   * another screen, so its end waits for that page's word.
   */
  | { readonly kind: "sent"; readonly sent: CastSending | undefined; readonly isHeld: boolean }
  /** The person chose a screen, and it is asked to take the cast castId. */
  | {
      readonly kind: "handOverStarted";
      readonly castId: number;
      readonly name: string;
      readonly startedMonoMs: number;
      readonly sentFromPositionMs: number | undefined;
    }
  /** The hand-over of castId ended without the screen taking it. */
  | { readonly kind: "handOverEnded"; readonly castId: number; readonly reason: HandOverEnd }
  /** The person cancelled the hand-over of castId: it ends with no card. */
  | { readonly kind: "handOverCancelled"; readonly castId: number }
  /** The film of cast castId plays here again, from back: "Play here", or the cast's end. */
  | { readonly kind: "playedHere"; readonly castId: number; readonly back: PlayedBack }
  /** The last page showing cast castId, over, let it go: nothing plays it elsewhere now. */
  | { readonly kind: "remoteGone"; readonly castId: number };

/** The output after change; output itself where change moves nothing. */
export function outputAfter(output: SessionOutput, change: OutputChange): SessionOutput {
  switch (change.kind) {
    case "sent":
      return afterSent(output, change.sent, change.isHeld);
    case "handOverStarted":
      return {
        ...output,
        where: {
          kind: "handingOver",
          castId: change.castId,
          name: change.name,
          isSeen: false,
          startedMonoMs: change.startedMonoMs,
          sentFromPositionMs: change.sentFromPositionMs,
        },
        ended: undefined,
      };
    case "handOverEnded":
      return handOverEnded(output, change.castId, change.reason);
    case "handOverCancelled":
      return handOverEnded(output, change.castId, undefined);
    case "playedHere":
      return {
        where: { kind: "here" },
        round: output.round + 1,
        back: change.back,
        leftCastId: change.castId,
        ended: undefined,
      };
    case "remoteGone":
      return remoteGone(output, change.castId);
  }
}

/** The output as the hand-over of castId ends, for reason (undefined: cancelled); itself if none. */
function handOverEnded(
  output: SessionOutput,
  castId: number,
  reason: HandOverEnd | undefined,
): SessionOutput {
  const { where } = output;
  return where.kind === "handingOver" && where.castId === castId
    ? backHere(output, castId, reason)
    : output;
}

/** The output as the last page showing cast castId, over, lets it go. */
function remoteGone(output: SessionOutput, castId: number): SessionOutput {
  const { where } = output;
  return where.kind === "another" && where.isOver && where.cast.castId === castId
    ? { ...output, where: { kind: "here" }, leftCastId: castId }
    : output;
}

/**
 * The hand-over of castId over with the film here as it played, round and back kept, so nothing plays
 * it anew: why it ended, for its card, or none for one cancelled; the cast left, so a late taking of
 * it does not take the film away.
 */
function backHere(
  output: SessionOutput,
  castId: number,
  reason: HandOverEnd | undefined,
): SessionOutput {
  const name = output.where.kind === "handingOver" ? output.where.name : "";
  return {
    ...output,
    where: { kind: "here" },
    leftCastId: castId,
    ended: reason === undefined ? undefined : { castId, name, reason },
  };
}

/** The output after the server's word on the cast this device sends (sent). */
function afterSent(
  output: SessionOutput,
  sent: CastSending | undefined,
  isHeld: boolean,
): SessionOutput {
  const taken = sent?.isAccepted === true && sent.castId !== output.leftCastId ? sent : undefined;
  const word = { sent, taken, isHeld };
  const { where } = output;
  if (where.kind === "handingOver") {
    return sentWhileHandingOver(output, where, word);
  }
  if (where.kind === "another") {
    return sentWhileElsewhere(output, where, word);
  }
  return taken === undefined ? output : onAnother(output, taken);
}

/** The server's word on the cast sent, that cast where it is taken and not left, and isHeld. */
interface SentWord {
  readonly sent: CastSending | undefined;
  readonly taken: CastSending | undefined;
  readonly isHeld: boolean;
}

/** The output handing over (where) after the server's word. */
function sentWhileHandingOver(
  output: SessionOutput,
  where: Extract<OutputWhere, { kind: "handingOver" }>,
  word: SentWord,
): SessionOutput {
  if (word.sent?.castId !== where.castId) {
    return where.isSeen ? backHere(output, where.castId, "lost") : output;
  }
  if (word.taken !== undefined) {
    return onAnother(output, word.taken); // accepted: playback here stops only now
  }
  return where.isSeen ? output : { ...output, where: { ...where, isSeen: true } };
}

/** The output on another screen (where) after the server's word. */
function sentWhileElsewhere(
  output: SessionOutput,
  where: Extract<OutputWhere, { kind: "another" }>,
  word: SentWord,
): SessionOutput {
  const { sent, taken } = word;
  if (sent?.castId === where.cast.castId) {
    return sent === where.cast && !where.isOver ? output : onAnother(output, sent);
  }
  if (taken !== undefined) {
    return onAnother(output, taken);
  }
  if (word.isHeld) {
    return where.isOver ? output : { ...output, where: { ...where, isOver: true } };
  }
  return { ...output, where: { kind: "here" }, leftCastId: where.cast.castId };
}

/** The output on the screen cast plays on. */
function onAnother(output: SessionOutput, cast: CastSending): SessionOutput {
  return { ...output, where: { kind: "another", cast, isOver: false }, ended: undefined };
}
