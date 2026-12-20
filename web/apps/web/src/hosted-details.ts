// SPDX-License-Identifier: MPL-2.0

// Apart from watch-together.tsx, whose page loads only when it is first shown: the bar of what plays
// elsewhere holds the details at hand on every screen (now-playing.tsx, D722 §7), as the tray's sign
// did, and loads no player for it (the audit of 2026-10-25, W1).

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";
import { useEffect } from "react";

import { tabStorage } from "./browser-storage.ts";
import { ApiProblem, dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { noteLinks } from "./session-company.ts";
import { useMembership } from "./together-membership.ts";
import {
  heldAnswer,
  rememberAnswer,
  useResource,
  type Resource,
  type ResourceOptions,
} from "./use-resource.ts";

/**
 * The key the details of the session sessionId are read by (useResource): the tab holds their last
 * answer, so the session's page shows them the moment it opens and the server's answer replaces them
 * as it comes (D478). Opened, it waited for the server first, and the owner found it slow: "Ideally
 * that should be instantaneous" (2026-10-12).
 */
export function hostedDetailsKey(sessionId: number): string {
  return `together/${String(sessionId)}`;
}

/** Asks for a session's details. */
async function detailsOf(api: Api, sessionId: number): Promise<SessionDetails> {
  return dataOrThrow(await api.GET("/together/{id}", { params: { path: { id: sessionId } } }));
}

/**
 * The details of the session sessionId this tab hosts, read under hostedDetailsKey with options, and
 * how to read them again (watch-together.tsx).
 */
export function useHostedDetailsRead(
  sessionId: number,
  options?: ResourceOptions<SessionDetails>,
): [Resource<SessionDetails>, () => void] {
  const { api } = useServices();
  const read = useResource(
    hostedDetailsKey(sessionId),
    async () => await detailsOf(api, sessionId),
    options,
  );
  const [details] = read;
  const links = details.state === "loaded" ? details.value.links : undefined;
  useEffect(() => {
    if (links !== undefined) {
      noteLinks(sessionId, links ?? []); // who is invited, for the session store's company
    }
  }, [sessionId, links]);
  return read;
}

/** Has the details of the session this tab hosts at hand before its page opens (hostedDetailsKey). */
export function usePrefetchedHostedDetails(): void {
  const { api } = useServices();
  const membership = useMembership(tabStorage, "host");
  const sessionId = membership?.sessionId;
  useEffect(() => {
    if (sessionId === undefined || heldAnswer(hostedDetailsKey(sessionId)) !== undefined) {
      return;
    }
    detailsOf(api, sessionId).then(
      (details) => {
        rememberAnswer(hostedDetailsKey(sessionId), details);
        noteLinks(sessionId, details.links ?? []);
      },
      () => undefined, // the controls ask again as they open
    );
  }, [api, sessionId]);
}

/**
 * Reads the session's details again, by onChanged, once the group plays a film they do not name,
 * isNamedElse: its name and length, which the details carry (TogetherPlays).
 */
export function useReadAgainWhenNamedElse(isNamedElse: boolean, onChanged: () => void): void {
  useEffect(() => {
    if (isNamedElse) {
      onChanged(); // its name and length, which the details carry
    }
  }, [isNamedElse, onChanged]);
}

/** Whether a failure to read the session means it is over: ended, or no longer the host's. */
function isSessionOver(cause: unknown): boolean {
  return cause instanceof ApiProblem && (cause.code === "notFound" || cause.code === "forbidden");
}

/**
 * Whether the session this tab hosts is over, as reading its details says (isSessionOver); over,
 * it is given up by onOver, and asked for no more.
 */
export function useHostedSessionOver(
  details: Resource<SessionDetails>,
  onOver: () => void,
): boolean {
  const isOver = details.state === "failed" && isSessionOver(details.cause);
  useEffect(() => {
    if (isOver) {
      onOver();
    }
  }, [isOver, onOver]);
  return isOver;
}

/**
 * Closes a link's dialog, by close, once someone joins by it while it is open (isJoined): the person
 * it was shown for is in, and the host need not close it themselves (the owner, 2026-10-12). A used
 * link shown again to pass on stays open.
 */
export function useClosedOnJoining(isJoined: boolean, close: (dialog: undefined) => void): void {
  useEffect(() => {
    if (isJoined) {
      close(undefined);
    }
  }, [isJoined, close]);
}

/** A session as its host sees it: its links and members, with the host's notes. */
export type SessionDetails = components["schemas"]["TogetherDetailsOutputBody"];
