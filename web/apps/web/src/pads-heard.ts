// SPDX-License-Identifier: MPL-2.0

/**
 * The Debug drawer's Controllers seen, its behaviour (the owner, 2026-12-25; `keys-heard.tsx` draws
 * it): the controllers the page's Gamepad API gives, read by the app's own poll (input-pad-poll.ts),
 * and their latest inputs. Chromium on Android gives a page using that API the arrows of a remote it
 * counts a joystick as a controller's buttons, never as keys (idiosyncrasies.md, "Chromium on
 * Android"), so a remote whose arrows Keys heard never lists shows here, or nowhere.
 */

import { useEffect, useState } from "react";

import { listenToPads, type PadState } from "./input-pad-poll.ts";

/** A controller as the poll last read it. */
export interface SeenPad {
  readonly index: number;
  readonly id: string;
  readonly mapping: string;
  readonly axes: number;
  readonly held: readonly number[];
}

/** One input of a controller the page heard, as the Debug drawer lists it. */
export type HeardPadInput = { readonly number: number; readonly index: number } & (
  | { readonly kind: "button"; readonly button: number }
  | { readonly kind: "stick"; readonly direction: string }
  | { readonly kind: "axis"; readonly axis: number; readonly value: number }
);

/** How many of the latest inputs the list keeps, as Keys heard keeps its keys. */
const inputsKept = 8;

/** The controllers as the drawer shows them: what each is and holds, not its axes' every move. */
function seenOf(pads: readonly PadState[]): SeenPad[] {
  return pads.map((pad) => ({
    index: pad.index,
    id: pad.id,
    mapping: pad.mapping,
    axes: pad.axes.length,
    held: pad.pressed,
  }));
}

/** Distributes Omit over the union of a heard input, so each kind keeps its own fields. */
type HeardWithoutNumber = HeardPadInput extends infer Each
  ? Each extends HeardPadInput
    ? Omit<Each, "number">
    : never
  : never;

/** The controllers seen now and their latest inputs, newest first, since the view drew. */
export function usePadsHeard(): {
  readonly seen: readonly SeenPad[];
  readonly heard: readonly HeardPadInput[];
} {
  const [seen, setSeen] = useState<readonly SeenPad[]>([]);
  const [heard, setHeard] = useState<readonly HeardPadInput[]>([]);
  useEffect(() => {
    let count = 0;
    let lastSeen = "[]";
    const told = (input: HeardWithoutNumber): void => {
      count += 1;
      const number = count;
      setHeard((before) => [{ ...input, number }, ...before].slice(0, inputsKept));
    };
    return listenToPads({
      onRead: (pads) => {
        const now = seenOf(pads);
        const said = JSON.stringify(now);
        if (said !== lastSeen) {
          lastSeen = said;
          setSeen(now);
        }
      },
      onPress: (press) => {
        if (press.kind === "pad") {
          told({ index: press.index, kind: "button", button: press.button });
        } else {
          told({ index: press.index, kind: "stick", direction: press.direction });
        }
      },
      onAxis: (crossing) => {
        told({ index: crossing.index, kind: "axis", axis: crossing.axis, value: crossing.value });
      },
    });
  }, []);
  return { seen, heard };
}
