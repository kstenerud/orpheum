// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { useEffect } from "react";

import { browserStorage, tabStorage, type StringStorage } from "./browser-storage.ts";
import { idempotent } from "@orpheum/sdk/idempotent";
import { ApiProblem, dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { offerCastAgain } from "./together-cast-back.ts";
import { useMembership, useViewerMembership } from "./together-membership.ts";
import { readUnlessFresh, rememberAnswer } from "./use-resource.ts";
import {
  noteHostedElsewhere,
  readHostedElsewhere,
  useHostedElsewhere,
  type HostedElsewhere,
} from "./session-store.ts";
import {
  forgetHeldHere,
  forgetMembership,
  heldHere,
  keepHeldHere,
  keepMembership,
  readMembership,
} from "./together-storage.ts";

/** One session the person is in, as GET /me/together lists it. */
type MyTogether = components["schemas"]["MyTogetherBody"];

/**
 * The session the person hosts on another device, as useHostedElsewhere has it, while this tab
 * neither hosts a session nor is a guest in one: what Watch Together then says, and offers to move
 * here (D442 §2). A signed-in guest's part elsewhere is not it: the seat's screen offers that
 * (together-seat.tsx, D867 §14).
 */
export function useHostedElsewhereHere(): HostedElsewhere | undefined {
  const elsewhere = useHostedElsewhere();
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useViewerMembership() !== undefined;
  return isHosting || isViewing || elsewhere?.isGuest === true ? undefined : elsewhere;
}

/**
 * Moving the session the person hosts on another device here, as Watching with offers it
 * (together-watching-with.tsx, moveHostingHere), asked under a press's idempotencyKey; says whether it
 * moved.
 */
export function useMoveHere(
  elsewhere: HostedElsewhere,
): (idempotencyKey: string) => Promise<boolean> {
  const { api } = useServices();
  const { sessionId } = elsewhere;
  return async (idempotencyKey) =>
    await moveHostingHere(api, { sessionId, move: moveOf(elsewhere) }, idempotencyKey);
}

/**
 * Notes, as a signed-in guest's place moves away from this device, the place as taken from here, so
 * the seat's screen says it moved and offers it back (together-seat.tsx, D867 §14): read before the
 * membership is forgotten.
 */
export function noteGuestPlaceTakenFrom(storage: StringStorage): void {
  const kept = readMembership(storage, "viewer");
  if (kept !== undefined) {
    keepHeldHere(storage, kept); // moved back here, bound again (D871 §2)
    noteHostedElsewhere({
      sessionId: kept.sessionId,
      deviceName: undefined,
      isGuest: true,
      isTakenFrom: true,
    });
  }
}

/**
 * Moves the session the person hosts on another device to this tab, which hosts it from then on, the
 * other device told it moved (D442 §2), and says whether it did. One the server no longer has, or
 * that is no longer theirs, is forgotten, so a new one may start.
 */
export async function moveHostingHere(
  api: Api,
  asked: MoveAsked,
  idempotencyKey: string,
): Promise<boolean> {
  const { sessionId, move } = asked;
  try {
    const moved = dataOrThrow(
      await api.POST("/together/{id}/host-here", {
        params: { path: { id: sessionId } },
        body: { ...heldBody(sessionId), move },
        ...idempotent(idempotencyKey),
      }),
    );
    hostsHereNow(moved);
    offerCastAgain(sessionId, moved.castAgain);
    return true;
  } catch (cause) {
    if (cause instanceof ApiProblem && (cause.code === "notFound" || cause.code === "forbidden")) {
      movedHere(sessionId);
      return false;
    }
    throw cause;
  }
}

/**
 * Keeps the session moved here, by the credential the move's answer gave, as this tab's to host from
 * now: neither noted elsewhere nor held for a move back (movedHere). Host from here makes it so
 * (moveHostingHere), and so does a take over of the film another device of the person's hosts it for
 * (take-over.ts): left noted as hosted elsewhere, the server's list then named this very device as
 * where it is hosted, with Take back (staging, 2026-12-27).
 */
export function hostsHereNow(moved: {
  readonly sessionId: number;
  readonly membershipCredential: string;
}): void {
  keepMembership(tabStorage(), "host", {
    sessionId: moved.sessionId,
    credential: moved.membershipCredential,
  });
  movedHere(moved.sessionId);
}

/** The button a move here names (D875 §4, §20): what the server does with the part's casts and this device's. */
export type Move = components["schemas"]["TogetherHereInputBody"]["move"];

/** A move here asked for: the session whose part moves, and the button pressed. */
export interface MoveAsked {
  readonly sessionId: number;
  readonly move: Move;
}

/**
 * The move a press moving a part here asks for, where no choice is offered: its cast taken over where
 * the server says this device may (canTakeOverCast), as the move used to keep it by itself, the film on
 * this screen otherwise (D875 §4, §20).
 */
export function moveOf(part: { readonly canTakeOverCast?: boolean | undefined }): Move {
  return part.canTakeOverCast === true ? "takeOverCast" : "moveHere";
}

/**
 * What a move here sends: the credential this browser held the session's place by before it moved
 * away, for the server to bind again, one key per device (D871 §2); nothing where it held none.
 */
export function heldBody(sessionId: number): { readonly heldCredential: string } | undefined {
  const held = heldHere(browserStorage(), sessionId);
  return held === undefined ? undefined : { heldCredential: held.credential };
}

/** Session sessionId's place is here, or gone: neither noted elsewhere nor held for a move back. */
function movedHere(sessionId: number): void {
  noteHostedElsewhere(undefined);
  if (heldHere(browserStorage(), sessionId) !== undefined) {
    forgetHeldHere(browserStorage());
  }
}

/**
 * Makes this tab the host's of the session the signed-in person hosts, found among their sessions
 * (GET /me/together), as Host from here does where they opened their own session's link, which they
 * cannot join as a guest (D867 §12). Nothing where they host none any longer.
 */
export async function hostOwnSessionHere(api: Api, idempotencyKey: string): Promise<void> {
  const hosted = (await mySessions(api)).find((each) => each.isHost);
  if (hosted !== undefined) {
    await moveHostingHere(
      api,
      { sessionId: hosted.sessionId, move: moveOf(hosted) },
      idempotencyKey,
    );
  }
}

/**
 * Takes the part the person has as a guest in a session they joined signed in, on another device, to
 * this browser, which keeps it from then on, the other device told it moved and their cast ended
 * (D555, the owner's point 3; the owner, 2026-11-25), and says whether it did. One the server no
 * longer has, or in which they are no longer a guest, is forgotten.
 */
export async function moveGuestPartHere(
  api: Api,
  asked: MoveAsked,
  idempotencyKey: string,
): Promise<boolean> {
  const { sessionId, move } = asked;
  try {
    const held = heldHere(browserStorage(), sessionId);
    const moved = dataOrThrow(
      await api.POST("/together/{id}/part-here", {
        params: { path: { id: sessionId } },
        body: { ...heldBody(sessionId), move },
        ...idempotent(idempotencyKey),
      }),
    );
    keepMembership(browserStorage(), "viewer", {
      sessionId: moved.sessionId,
      credential: moved.membershipCredential,
      // A place bound again by the credential held here keeps the locator held with it (D871 §2).
      locator: moved.locator === "" ? held?.locator : moved.locator,
    });
    movedHere(sessionId);
    offerCastAgain(sessionId, moved.castAgain);
    return true;
  } catch (cause) {
    if (cause instanceof ApiProblem && (cause.code === "notFound" || cause.code === "forbidden")) {
      movedHere(sessionId);
      return false;
    }
    throw cause;
  }
}

/**
 * Forgets the session this tab hosts when it is still the one hosted as the server was asked,
 * askedId, and the server's sessions do not include it as this person's to host.
 */
function forgetHostedIfGone(
  askedId: number | undefined,
  sessions: readonly { readonly sessionId: number; readonly isHost: boolean }[],
): void {
  const hosted = readMembership(tabStorage(), "host");
  if (hosted === undefined || hosted.sessionId !== askedId) {
    return;
  }
  if (!sessions.some((each) => each.isHost && each.sessionId === hosted.sessionId)) {
    forgetMembership(tabStorage(), "host");
  }
}

/**
 * Has back, on this device, the Watch Together sessions the signed-in person is in. One they joined
 * signed in stays on the device their part is on (D555, the owner's point 3): the server hands a
 * credential, kept for the viewer's page, only for a part on no device (D267 §2), and a membership
 * this browser keeps for it is left as it is; one on another device is noted as elsewhere, a guest's,
 * for Watch Together to offer to take it here, as the host's is. One they host stays on the device that started it, surviving a reload there in the tab's
 * storage (D442 §1): another device keeps no membership for it, and notes it as hosted elsewhere, on
 * the device the server names, for Watch Together to say so and offer to move it here; one they host
 * and joined as a guest from another device is not had back as a guest's either. A session this tab
 * hosts that the server no longer has, ended or lost with a restart, is forgotten: its sign stayed in
 * the status tray, a session gone (the owner's Android, 2026-10-11).
 */
export async function haveBackMySessions(api: Api, isAnew = false): Promise<void> {
  // The session hosted as the server was asked: one started while it answered is not forgotten.
  const asked = readMembership(tabStorage(), "host");
  haveBackListed(await mySessions(api, isAnew), asked?.sessionId);
}

/** The tab's key for the person's sessions, GET /me/together's answer (useResource, D478). */
const mySessionsKey = "me/together";

/**
 * The sessions the person is in (GET /me/together): the tab's answer where it was read a moment ago
 * (readUnlessFresh, D891 §3), as the page's start and then Watch Together asked for them; read anew
 * where isAnew, as the server said they changed.
 */
async function mySessions(api: Api, isAnew = false): Promise<readonly MyTogether[]> {
  const { sessions } = await readUnlessFresh(
    mySessionsKey,
    async () => dataOrThrow(await api.GET("/me/together")),
    isAnew,
  );
  return sessions ?? [];
}

/**
 * Has back the sessions the person is in as the page's start listed them (D723 §6), as
 * haveBackMySessions does with GET /me/together's answer, asking nothing, and keeps them for the tab
 * as that answer.
 */
export function haveBackSessionsListed(listed: readonly MyTogether[] | null): void {
  rememberAnswer(mySessionsKey, { sessions: listed });
  haveBackListed(listed ?? [], readMembership(tabStorage(), "host")?.sessionId);
}

/**
 * Has back the sessions listed, as haveBackMySessions does; askedHosting, the session this tab
 * hosted as the server was asked, which is forgotten where listed lacks it.
 */
function haveBackListed(listed: readonly MyTogether[], askedHosting: number | undefined): void {
  forgetHostedIfGone(askedHosting, listed);
  const hosted = listed.find((each) => each.isHost);
  noteHostedElsewhere(
    keepingTakenFrom(
      hosted === undefined || readMembership(tabStorage(), "host") !== undefined
        ? joinedElsewhere(listed, hosted?.sessionId)
        : {
            sessionId: hosted.sessionId,
            deviceName: hosted.deviceName,
            ...(hosted.castsEnding ? { castsEnding: hosted.castsEnding } : {}),
            ...(hosted.canTakeOverCast === true ? { canTakeOverCast: true } : {}),
          },
    ),
  );
  for (const each of listed) {
    // A session the person hosts is not had back as a guest's, though another device of theirs
    // joined it signed in: its sign stayed on, leading to "This session is over", once the host
    // ended it (the owner's Chrome, 2026-10-29).
    if (!each.isHost && each.sessionId !== hosted?.sessionId) {
      keepUnlessKept(each);
    }
  }
}

/**
 * The session the person joined signed in whose part is on another device, the server handing no
 * credential, as this browser keeps no membership for it; none for the one they host, hostedId.
 */
function joinedElsewhere(
  listed: readonly {
    readonly sessionId: number;
    readonly isHost: boolean;
    readonly membershipCredential?: string | undefined;
    readonly deviceName?: string | undefined;
    readonly castsEnding?: string[] | null | undefined;
    readonly canTakeOverCast?: boolean | undefined;
  }[],
  hostedId: number | undefined,
): HostedElsewhere | undefined {
  const kept = readMembership(browserStorage(), "viewer")?.sessionId;
  const joined = listed.find(
    (each) =>
      !each.isHost &&
      each.sessionId !== hostedId &&
      each.membershipCredential === undefined &&
      each.sessionId !== kept,
  );
  if (joined === undefined) {
    return undefined;
  }
  const { sessionId, deviceName, castsEnding, canTakeOverCast } = joined;
  return {
    sessionId,
    deviceName,
    isGuest: true,
    ...(castsEnding ? { castsEnding } : {}),
    ...(canTakeOverCast === true ? { canTakeOverCast } : {}),
  };
}

/**
 * The note of a session elsewhere, next, as the server's list says it, keeping this device's Take back
 * while the page is open (D867 §13): the mark of a place taken from here stays on the same place as it
 * is noted again, Take back not turning into Host from here, nor the seat's "moved to" into "watching
 * together on" (D867 §14), as the person's sessions are had back.
 */
function keepingTakenFrom(next: HostedElsewhere | undefined): HostedElsewhere | undefined {
  const last = readHostedElsewhere();
  if (last?.isTakenFrom !== true) {
    return next;
  }
  if (next === undefined) {
    return undefined;
  }
  const isSamePlace =
    next.sessionId === last.sessionId && (next.isGuest ?? false) === (last.isGuest ?? false);
  return isSamePlace ? { ...last, ...next, isTakenFrom: true } : next;
}

/** Keeps a joined session's membership, unless this browser keeps one for it already. */
function keepUnlessKept(each: {
  readonly sessionId: number;
  readonly membershipCredential?: string | undefined;
  readonly locator?: string | undefined;
}): void {
  const storage = browserStorage();
  if (
    each.membershipCredential !== undefined &&
    readMembership(storage, "viewer")?.sessionId !== each.sessionId
  ) {
    keepMembership(storage, "viewer", {
      sessionId: each.sessionId,
      credential: each.membershipCredential,
      locator: each.locator,
    });
  }
}

/**
 * Has back the person's sessions as the signed-in client opens (haveBackMySessions), unless the
 * page's start listed them (HandedFirstRead): a session this person is in follows them to this device
 * (D267 §2); one not had back is offered again by the screens that start or join one.
 */
export function useHasBackMySessions(): void {
  const { api, firstRead } = useServices();
  useEffect(() => {
    // The page's start had them back already, as it drew (D723 §6): asked only past it.
    if (firstRead?.tookTheSessions() === true) {
      return;
    }
    void haveBackMySessions(api).catch(() => undefined);
  }, [api, firstRead]);
}

/**
 * Has back the person's Watch Together sessions again each time the server says their part changed,
 * here or on another device of theirs (changes, LiveSnapshot.togetherChanges): what Watch Together
 * offers follows it without a reload. A page open before a session started elsewhere offered "Start
 * a session", and one kept offering "Move it here" after the session ended (the owner's staging walk,
 * 2026-11-25).
 */
export function useHasBackMySessionsAsTheyChange(changes: number): void {
  const { api } = useServices();
  useEffect(() => {
    if (changes > 0) {
      void haveBackMySessions(api, true).catch(() => undefined); // the next change's, or the next load's
    }
  }, [changes, api]);
}
