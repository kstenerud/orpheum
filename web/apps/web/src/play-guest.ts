// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { createContext, useContext, type Context } from "react";

import type { GuestsCast } from "./together-guest-cast.tsx";
import type { KeptVideo } from "./together-tap.ts";

// Who the Play page plays for when that is a guest: what its pieces, and the app's, read of it.

/**
 * What a guest by link, signed in to nothing, brings to the Play page of their group's film from the
 * page around it (play-join.tsx's GuestsWayIn), which holds it across the films the group plays: the
 * session's kept video, whether they joined on this page, how their session ends there, and the
 * session's action standing as that page came.
 */
export interface LinkGuest {
  readonly kept: KeptVideo;
  /** Whether the page joined by the link itself, rather than came back to the membership. */
  readonly hasJoinedHere: boolean;
  readonly onOver: (reason: TogetherEndReason) => void;
  /**
   * The change number of the session's action standing as the page around came, which no notice
   * tells (useTellsOthersActions): the first seq asked of it, kept, so the Play page its page moves
   * to as the group's film starts tells the action that started it, told on the page it left as it
   * went.
   */
  readonly actionSeqAsCame: (seq: number) => number;
}

/** The guest by link a Play page shows the group's film to; undefined for anyone signed in. */
export const LinkGuestContext: Context<LinkGuest | undefined> = createContext<
  LinkGuest | undefined
>(undefined);

/**
 * A guest by link's cast to a Chromecast as their membership, and their AirPlay (D518, D519 §1), with
 * the session it is cast in, as the snapshot its holder reads (together-guest-cast.tsx's
 * LinkGuestsCastHolder); undefined for anyone signed in, who casts as a person (cast-to.tsx).
 */
export interface LinkGuestsCast {
  readonly cast: GuestsCast;
  readonly snapshot: TogetherSnapshot | undefined;
}

/** The cast of the guest by link whose page and bar it is under (LinkGuestsCast), or undefined. */
export const LinkGuestsCastContext: Context<LinkGuestsCast | undefined> = createContext<
  LinkGuestsCast | undefined
>(undefined);

/** The guest by link the Play page plays for (LinkGuestContext), or undefined. */
export function useLinkGuest(): LinkGuest | undefined {
  return useContext(LinkGuestContext);
}

/**
 * Whether the page plays for a guest, whom the core refuses every route of a person's own, their
 * preferences and a file's waits among them: a guest receiver, signed in for one cast alone (D469
 * §4), which the core opens only its cast's film's routes to, its Up next among them (D471 §1); or a
 * Watch Together guest's film, the host's, whose sound and subtitles the guest chooses for themselves
 * alone (D471). Its player asks for none of those routes, offering no levelling's waits and keeping
 * no sound or subtitle choice as the person's. False on every other page, and before the page knows
 * who is signed in.
 */
export const IsGuestContext: Context<boolean> = createContext(false);

/** Whether the page plays for a guest (IsGuestContext). */
export function useIsGuest(): boolean {
  return useContext(IsGuestContext);
}

/** A guest by link's cast as their membership (LinkGuestsCast); undefined for anyone else. */
export function useLinkGuestsCast(): GuestsCast | undefined {
  return useContext(LinkGuestsCastContext)?.cast;
}
