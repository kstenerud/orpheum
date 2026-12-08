// SPDX-License-Identifier: MPL-2.0

import { createContext, use, useRef, type Context, type JSX, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useKeepsThePanelAtHome, useShowsThePanelHere } from "./for-testers-panel.ts";

/**
 * The player's For testers panel (item 9 of ui-audit-2026-11-04.md; D418 §1): the notes and tools a
 * tester reads, which sat under the film until the film filled the window and hid them. They are
 * kept here, drawn and running while the film plays, in the page but hidden (ForTestersHome), and
 * shown when ⁝'s For testers opens its dialog (player-menus.tsx). Undefined outside a player that
 * gives one, or drawn with no document, where they show in place.
 */
export const ForTestersContext: Context<HTMLElement | undefined> = createContext<
  HTMLElement | undefined
>(undefined);

/** Keeps the player's For testers panel in the page, hidden, while For testers is closed. */
export function ForTestersHome(): JSX.Element | null {
  const panel = use(ForTestersContext);
  const homeRef = useRef<HTMLDivElement>(null);
  useKeepsThePanelAtHome(panel, homeRef);
  return panel === undefined ? null : <div ref={homeRef} hidden />;
}

/** Its children in the player's For testers panel where one is given (ForTestersContext), else in place. */
export function ForTesters(props: { readonly children: ReactNode }): JSX.Element {
  const panel = use(ForTestersContext);
  return panel === undefined ? <>{props.children}</> : createPortal(props.children, panel);
}

/** Shows the player's For testers panel here while drawn, putting it back in its hidden home after. */
export function ForTestersShown(): JSX.Element | null {
  const panel = use(ForTestersContext);
  const placeRef = useRef<HTMLDivElement>(null);
  useShowsThePanelHere(panel, placeRef);
  return panel === undefined ? null : <div ref={placeRef} />;
}
