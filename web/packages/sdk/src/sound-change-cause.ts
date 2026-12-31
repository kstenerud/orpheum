// SPDX-License-Identifier: MPL-2.0

/**
 * What changed an element's volume or muting, as its player's report says it (D898 §3): the viewer's
 * control on the screen, a key, or the app's own code (a muted autoplay, the levelling, a voice
 * call's lowering). The code that sets an element's sound says why first (soundChangedBy); a change
 * nothing said is the browser's or the system's own, "browser" in the report.
 */

/** What a change of an element's sound came from, as the code that made it says. */
export type SoundChangeCause = "control" | "keyboard" | "player";

/**
 * How long a cause said holds for the element's volumechange events after it: the element tells of
 * its change in a task queued after the write, and a write that changes nothing tells of none, so a
 * cause left unheard ends here rather than being taken for a later change of the browser's. A change
 * of the browser's within it is taken for the code's: the report says where it can tell.
 */
export const soundChangeCauseHoldsMs = 1000;

const causes = new WeakMap<object, { readonly cause: SoundChangeCause; readonly saidMs: number }>();

/**
 * Says that the code about to set media's volume or muting does so for cause, which its next
 * volumechange events, for soundChangeCauseHoldsMs, are taken to come from.
 */
export function soundChangedBy(
  media: object,
  cause: SoundChangeCause,
  nowMs: () => number = () => performance.now(),
): void {
  causes.set(media, { cause, saidMs: nowMs() });
}

/** What the change of media's sound heard now came from: the cause last said, if it still holds. */
export function soundChangeCauseOf(
  media: object,
  nowMs: () => number = () => performance.now(),
): SoundChangeCause | undefined {
  const said = causes.get(media);
  return said !== undefined && nowMs() - said.saidMs <= soundChangeCauseHoldsMs
    ? said.cause
    : undefined;
}
