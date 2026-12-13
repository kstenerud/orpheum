// SPDX-License-Identifier: MPL-2.0

import { changeAlong, type LineChange } from "./line-animation.ts";
import { shareGoneOf, timesAlongOf } from "./line-turn.ts";
import type { LineRecolour } from "./subtitle-colours.ts";
import { cssOf, type AssColour } from "./subtitle-styles.ts";

/** The colour share of the way from one colour to another, each channel and its alpha evenly. */
function mixedOf(from: AssColour, to: AssColour, share: number): AssColour {
  const along = (one: number, other: number): number => Math.round(one + (other - one) * share);
  return {
    red: along(from.red, to.red),
    green: along(from.green, to.green),
    blue: along(from.blue, to.blue),
    alpha: along(from.alpha, to.alpha),
  };
}

/** A line of the page's caption whose colours change: its words, and its start in the video's time. */
export interface RecolouringLine {
  readonly element: HTMLElement;
  readonly recolour: LineRecolour;
  readonly startTime: number;
  /**
   * The text-shadows its edge is drawn by in a colour (`edgeShadowsIn`), undefined for an edge that
   * is no text-shadow, a box, whose colour stays as it starts.
   */
  readonly edgeIn: (colour: string) => string | undefined;
}

/** The colours of a line whose colours change so, share of the way along, as CSS writes them. */
function coloursAt(
  line: Pick<RecolouringLine, "recolour" | "edgeIn">,
  share: number,
): { readonly text: string; readonly edge: string | undefined } {
  const { text, edge } = line.recolour;
  return {
    text: cssOf(mixedOf(text.from, text.to, share)),
    edge: edge === undefined ? undefined : line.edgeIn(cssOf(mixedOf(edge.from, edge.to, share))),
  };
}

/**
 * A line's changes of colour as the browser animates them (D707 §2): its words' `color`, and the
 * `textShadow` its edge is drawn by where the transform colours its edge and that edge is drawn by
 * one, each evenly between the times its transform goes evenly between; none for one that changes at
 * no time after its start.
 */
export function recolourChangesOf(
  line: Pick<RecolouringLine, "recolour" | "edgeIn">,
): LineChange[] {
  const times = timesAlongOf(line.recolour);
  const at = (seconds: number): number[] => [shareGoneOf(line.recolour, seconds)];
  const text = changeAlong("color", times, {
    at,
    valueOf: ([share = 0]) => coloursAt(line, share).text,
  });
  const edge =
    coloursAt(line, 0).edge === undefined
      ? undefined
      : changeAlong("textShadow", times, {
          at,
          valueOf: ([share = 0]) => coloursAt(line, share).edge ?? "none",
        });
  return [text, edge].filter((change) => change !== undefined);
}

/**
 * Draws each of lines in its colours at the video's time now, as they stand: what their animations
 * are drawn over, and all a browser that animates nothing draws (D707 §4).
 */
export function drawRecoloursAt(lines: readonly RecolouringLine[], now: number): void {
  for (const line of lines) {
    const colours = coloursAt(line, shareGoneOf(line.recolour, now - line.startTime));
    line.element.style.color = colours.text;
    if (colours.edge !== undefined) {
      line.element.style.textShadow = colours.edge;
    }
  }
}
