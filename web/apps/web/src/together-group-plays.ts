// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useCallback, useEffect, useRef } from "react";

import { useLinkGuest } from "./play-guest.ts";
import { useSessionEnd } from "./together-session-end.ts";

// What a guest's session plays, and its end, as the session tells a guest's page: the behaviour
// together-what-plays.tsx's askers and the viewer's pages follow.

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
const groupKnownWithinMs = 3000;

/** Tells onAnswered what the session plays as snapshot first says it, or nothing past the wait. */
export function useToldWhatPlays(
  snapshot: TogetherSnapshot | undefined,
  onAnswered: (plays: GroupPlays) => void,
): void {
  const { over } = useSessionEnd(true, undefined);
  // A guest by link's session ends as the page around their Play page ends it (GuestsWayIn).
  const end = useLinkGuest()?.onOver ?? over.end;
  const plays = groupPlaysOf(snapshot);
  const fileId = plays?.kind === "film" ? plays.fileId : 0;
  const isAnswered = plays !== undefined;
  useEffect(() => {
    if (isAnswered) {
      onAnswered(fileId === 0 ? { kind: "nothing" } : { kind: "film", fileId });
    }
  }, [isAnswered, fileId, onAnswered]);
  const ends = useCallback(
    (reason: TogetherEndReason) => {
      onAnswered({ kind: "over" });
      end(reason);
    },
    [end, onAnswered],
  );
  useOverWhenEnded(snapshot, ends, "gone");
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

/**
 * What a session the server ends with no reason is to a page: nothing it acts on (the viewer's and the
 * host's), or gone, a session the server no longer has, lost with a restart or ended unseen (a
 * guest's asker and dialog).
 */
export type EndedWithNoReason = "unsaid" | "gone";

/**
 * Ends a session for this page as the server ends it, by onOver with its reason; one ended with none
 * as withNoReason says.
 */
export function useOverWhenEnded(
  snapshot: TogetherSnapshot | undefined,
  onOver: (reason: TogetherEndReason) => void,
  withNoReason: EndedWithNoReason,
): void {
  const endReason = snapshot?.status === "ended" ? reasonOf(snapshot, withNoReason) : undefined;
  useEffect(() => {
    if (endReason !== undefined) {
      onOver(endReason);
    }
  }, [endReason, onOver]);
}

/** An ended session's reason, one with none as withNoReason says. */
function reasonOf(
  snapshot: TogetherSnapshot,
  withNoReason: EndedWithNoReason,
): TogetherEndReason | undefined {
  return withNoReason === "gone" ? (snapshot.endReason ?? "gone") : snapshot.endReason;
}
