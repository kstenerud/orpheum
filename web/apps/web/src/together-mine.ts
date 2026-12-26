// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { useEffect } from "react";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { idempotent } from "./idempotent.ts";
import { ApiProblem, dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useMembership } from "./together-membership.ts";
import {
  noteHostedElsewhere,
  readHostedElsewhere,
  useHostedElsewhere,
  type HostedElsewhere,
} from "./session-store.ts";
import { forgetMembership, keepMembership, readMembership } from "./together-storage.ts";

/** One session the person is in, as GET /me/together lists it. */
type MyTogether = components["schemas"]["MyTogetherBody"];

/**
 * The session the person hosts on another device, as useHostedElsewhere has it, while this tab
 * neither hosts a session nor is a guest in one: what Watch Together then says, and offers to move
 * here (D442 §2).
 */
export function useHostedElsewhereHere(): HostedElsewhere | undefined {
  const elsewhere = useHostedElsewhere();
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useMembership(browserStorage, "viewer") !== undefined;
  return isHosting || isViewing ? undefined : elsewhere;
}

/**
 * Moving elsewhere here, as Watching with offers it (together-watching-with.tsx): the session the
 * person hosts on another device (moveHostingHere), or, isGuest, their part as a guest there
 * (moveGuestPartHere), asked under a press's idempotencyKey; says whether it moved.
 */
export function useMoveHere(
  elsewhere: HostedElsewhere,
): (idempotencyKey: string) => Promise<boolean> {
  const { api } = useServices();
  const { sessionId, isGuest = false, link } = elsewhere;
  if (isGuest && link !== undefined) {
    return async (idempotencyKey) => await movePlaceBackByLink(api, link, idempotencyKey);
  }
  return async (idempotencyKey) =>
    await (isGuest ? moveGuestPartHere : moveHostingHere)(api, sessionId, idempotencyKey);
}

/**
 * Take back, for a signed-in guest whose place, joined by link, moved away from this device: the link
 * joined again here moving the place back, as a guest by link alone takes theirs (useTakeBack), since
 * the place is the account's no more where another account opened the link (D867 §13). Says whether it
 * moved; a link that no longer admits is forgotten, with the note.
 */
export async function movePlaceBackByLink(
  api: Api,
  link: string,
  idempotencyKey: string,
): Promise<boolean> {
  try {
    const joined = dataOrThrow(
      await api.POST("/together/join", {
        body: { secret: link, shouldMoveHere: true },
        ...idempotent(idempotencyKey),
      }),
    );
    keepMembership(browserStorage(), "viewer", {
      sessionId: joined.sessionId,
      credential: joined.membershipCredential,
      locator: joined.locator,
      link,
    });
    noteHostedElsewhere(undefined);
    return true;
  } catch (cause) {
    if (cause instanceof ApiProblem && cause.code === "notFound") {
      noteHostedElsewhere(undefined);
      return false;
    }
    throw cause;
  }
}

/**
 * Notes, as a signed-in guest's place moves away from this device, the place as taken from here, so
 * Watching with offers Take back (D867 §13): read before the membership is forgotten.
 */
export function noteGuestPlaceTakenFrom(): void {
  const kept = readMembership(browserStorage(), "viewer");
  if (kept !== undefined) {
    noteHostedElsewhere({
      sessionId: kept.sessionId,
      deviceName: undefined,
      isGuest: true,
      isTakenFrom: true,
      ...(kept.link === undefined ? {} : { link: kept.link }),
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
  sessionId: number,
  idempotencyKey: string,
): Promise<boolean> {
  try {
    const moved = dataOrThrow(
      await api.POST("/together/{id}/host-here", {
        params: { path: { id: sessionId } },
        ...idempotent(idempotencyKey),
      }),
    );
    keepMembership(tabStorage(), "host", {
      sessionId: moved.sessionId,
      credential: moved.membershipCredential,
    });
    noteHostedElsewhere(undefined);
    return true;
  } catch (cause) {
    if (cause instanceof ApiProblem && (cause.code === "notFound" || cause.code === "forbidden")) {
      noteHostedElsewhere(undefined);
      return false;
    }
    throw cause;
  }
}

/**
 * Makes this tab the host's of the session the signed-in person hosts, found among their sessions
 * (GET /me/together), as Host from here does where they opened their own session's link, which they
 * cannot join as a guest (D867 §12). Nothing where they host none any longer.
 */
export async function hostOwnSessionHere(api: Api, idempotencyKey: string): Promise<void> {
  const { sessions } = dataOrThrow(await api.GET("/me/together"));
  const hosted = (sessions ?? []).find((each) => each.isHost);
  if (hosted !== undefined) {
    await moveHostingHere(api, hosted.sessionId, idempotencyKey);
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
  sessionId: number,
  idempotencyKey: string,
): Promise<boolean> {
  try {
    const moved = dataOrThrow(
      await api.POST("/together/{id}/part-here", {
        params: { path: { id: sessionId } },
        ...idempotent(idempotencyKey),
      }),
    );
    keepMembership(browserStorage(), "viewer", {
      sessionId: moved.sessionId,
      credential: moved.membershipCredential,
      locator: moved.locator,
    });
    noteHostedElsewhere(undefined);
    return true;
  } catch (cause) {
    if (cause instanceof ApiProblem && (cause.code === "notFound" || cause.code === "forbidden")) {
      noteHostedElsewhere(undefined);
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
export async function haveBackMySessions(api: Api): Promise<void> {
  // The session hosted as the server was asked: one started while it answered is not forgotten.
  const asked = readMembership(tabStorage(), "host");
  const { sessions } = dataOrThrow(await api.GET("/me/together"));
  haveBackListed(sessions ?? [], asked?.sessionId);
}

/**
 * Has back the sessions the person is in as the page's start listed them (D723 §6), as
 * haveBackMySessions does with GET /me/together's answer, asking nothing.
 */
export function haveBackSessionsListed(listed: readonly MyTogether[] | null): void {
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
  return joined === undefined
    ? undefined
    : { sessionId: joined.sessionId, deviceName: joined.deviceName, isGuest: true };
}

/**
 * The note of a session elsewhere, next, as the server's list says it, keeping this device's Take back
 * while the page is open (D867 §13): the mark of a place taken from here stays on the same place as it
 * is noted again, Take back not turning into Host from here or Move it here as the person's sessions
 * are had back; and a guest's place held by its link stays noted though the list lacks it, the place
 * being another account's or none's once the link moved it.
 */
function keepingTakenFrom(next: HostedElsewhere | undefined): HostedElsewhere | undefined {
  const last = readHostedElsewhere();
  if (last?.isTakenFrom !== true) {
    return next;
  }
  if (next === undefined) {
    return last.link === undefined ? undefined : last;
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
      void haveBackMySessions(api).catch(() => undefined); // the next change's, or the next load's
    }
  }, [changes, api]);
}
