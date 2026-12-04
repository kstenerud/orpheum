// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason, TogetherSnapshot } from "@orpheum/sdk";
import { useEffect, useRef, type JSX } from "react";

import { useToken } from "./services.tsx";
import { useSessionEnd } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";
import { useTogether } from "./use-together.ts";
import { useGuestSession, useHasGuestSessionHolder } from "./together-voice.tsx";

/** What a guest's session plays, as it says: a film, nothing, or that the session is over. */
export type GroupPlays =
  | { readonly kind: "film"; readonly fileId: number }
  | { readonly kind: "nothing" }
  | { readonly kind: "over" };

/**
 * What a guest's session plays as its connection knows it now (snapshot): a film or nothing once
 * connected; undefined before, or once ended.
 */
export function groupPlaysOf(snapshot: TogetherSnapshot | undefined): GroupPlays | undefined {
  if (snapshot?.status !== "connected") {
    return undefined;
  }
  const fileId = snapshot.group?.fileId ?? 0;
  return fileId === 0 ? { kind: "nothing" } : { kind: "film", fileId };
}

/**
 * How long a guest's page waits for their session to say what it plays before it goes on without the
 * answer, in milliseconds: a round trip once the session's socket is open; a session that has not
 * said by then holds up no film. A Play page then plays its film as the person's own (WhoseFilm); a
 * guest's way in waits for the group's film on a page of its own (ToTheGroupsFilm). A justified
 * constant.
 */
export const groupKnownWithinMs = 3000;

/**
 * Asks a signed-in guest's session what it plays; one that has not said within groupKnownWithinMs is
 * taken to play nothing; a session over, ended or no longer there, ends for the guest
 * (useSessionEnd): home, told why. Under a GuestSessionHolder, as every signed-in page is, it asks
 * the session the holder holds, claimed for the while, so the page that shows the group's film
 * next goes on in the same connection: asked by a panel of its own, opened and closed, each page of
 * the join's way had the host see the guest join, leave and join again, and their voice connect and
 * go (found 2026-12-04). With no holder above, it asks by a panel of its own, which plays nothing.
 */
export function AsksWhatPlays(props: {
  readonly membership: Membership;
  readonly onAnswered: (plays: GroupPlays) => void;
}): JSX.Element {
  return useHasGuestSessionHolder() ? (
    <AsksTheHeldSession {...props} />
  ) : (
    <AsksByAPanel {...props} />
  );
}

/** AsksWhatPlays, of the session the holder above holds for it. */
function AsksTheHeldSession(props: {
  readonly membership: Membership;
  readonly onAnswered: (plays: GroupPlays) => void;
}): null {
  // Claimed before its tap: the voice waits for the page that shows the film, which has it.
  const held = useGuestSession(props.membership, false);
  useToldWhatPlays(held?.snapshot, props.onAnswered);
  return null;
}

/** AsksWhatPlays, by a panel of the session's own, which plays nothing and goes once told. */
function AsksByAPanel(props: {
  readonly membership: Membership;
  readonly onAnswered: (plays: GroupPlays) => void;
}): null {
  const { snapshot } = useTogether({
    credential: props.membership.credential,
    sessionToken: useToken(),
    role: "panel",
  });
  useToldWhatPlays(snapshot, props.onAnswered);
  return null;
}

/** Tells onAnswered what the session plays as snapshot first says it, or nothing past the wait. */
function useToldWhatPlays(
  snapshot: TogetherSnapshot | undefined,
  onAnswered: (plays: GroupPlays) => void,
): void {
  const { over } = useSessionEnd(true, undefined);
  const plays = groupPlaysOf(snapshot);
  const fileId = plays?.kind === "film" ? plays.fileId : 0;
  const isAnswered = plays !== undefined;
  const endReason = snapshot?.status === "ended" ? (snapshot.endReason ?? "gone") : undefined;
  useEffect(() => {
    if (isAnswered) {
      onAnswered(fileId === 0 ? { kind: "nothing" } : { kind: "film", fileId });
    }
  }, [isAnswered, fileId, onAnswered]);
  useEffect(() => {
    if (endReason !== undefined) {
      onAnswered({ kind: "over" });
      over.end(endReason);
    }
  }, [endReason, over, onAnswered]);
  useEffect(() => {
    const timer = setTimeout(() => {
      onAnswered({ kind: "nothing" });
    }, groupKnownWithinMs);
    return () => {
      clearTimeout(timer);
    };
  }, [onAnswered]);
}

/** Tells onGroupFilm each film the group plays, and 0 once one it played stops; unknown, nothing. */
export function useFollowsTheGroupsFilm(
  snapshot: TogetherSnapshot | undefined,
  onGroupFilm: ((fileId: number) => void) | undefined,
): void {
  const fileId = snapshot?.group?.fileId;
  const hasPlayedRef = useRef(false);
  useEffect(() => {
    if (fileId !== undefined && (fileId !== 0 || hasPlayedRef.current)) {
      hasPlayedRef.current = true;
      onGroupFilm?.(fileId);
    }
  }, [fileId, onGroupFilm]);
}

/** Ends the viewer's session as the server ends it, with its reason. */
export function useOverWhenEnded(
  snapshot: TogetherSnapshot | undefined,
  onOver: (reason: TogetherEndReason) => void,
): void {
  const endReason = snapshot?.status === "ended" ? snapshot.endReason : undefined;
  useEffect(() => {
    if (endReason !== undefined) {
      onOver(endReason);
    }
  }, [endReason, onOver]);
}
