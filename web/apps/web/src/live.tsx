// SPDX-License-Identifier: MPL-2.0

import type { JSX, ReactNode } from "react";

import { CastStartPress } from "./cast-start.tsx";
import { LiveContext, usePageLive } from "./page-live.ts";

/**
 * Holds the page's live connection while it is signed in, so the person's other devices see it is
 * open and can cast to it (D337 §2); a cast handed to it is received, the film's Play page opened.
 */
export function LiveProvider(props: { readonly children: ReactNode }): JSX.Element {
  const { live, received } = usePageLive();
  const { held, onPressed, onHeldGone } = received;
  return (
    <LiveContext value={live}>
      {props.children}
      {held === undefined ? null : (
        <CastStartPress key={held.castId} cast={held} onPressed={onPressed} onGone={onHeldGone} />
      )}
    </LiveContext>
  );
}
