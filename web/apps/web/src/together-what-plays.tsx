// SPDX-License-Identifier: MPL-2.0

import type { TogetherEndReason, TogetherSnapshot } from "@orpheum/sdk";
import { useEffect, useRef } from "react";

import { useToken } from "./services.tsx";
import { useSessionEnd } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";
import { useTogether } from "./use-together.ts";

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
 * Asks a signed-in guest's session what it plays, by a panel of it, which plays nothing and goes once
 * told; one that has not said within groupKnownWithinMs is taken to play nothing; a session over,
 * ended or no longer there, ends for the guest (useSessionEnd): home, told why.
 */
export function AsksWhatPlays(props: {
  readonly membership: Membership;
  readonly onAnswered: (plays: GroupPlays) => void;
}): null {
  const { snapshot } = useTogether({
    credential: props.membership.credential,
    sessionToken: useToken(),
    role: "panel",
  });
  const { over } = useSessionEnd(true, undefined);
  const plays = groupPlaysOf(snapshot);
  const fileId = plays?.kind === "film" ? plays.fileId : 0;
  const isAnswered = plays !== undefined;
  const endReason = snapshot?.status === "ended" ? (snapshot.endReason ?? "gone") : undefined;
  const { onAnswered } = props;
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
  return null;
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
