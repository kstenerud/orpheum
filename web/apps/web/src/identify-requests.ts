// SPDX-License-Identifier: MPL-2.0

/**
 * Needs a match's requests (identify.tsx, candidate-chooser.tsx): the films and series waiting for
 * one, ambiguous or unidentified (GET /items, every page), read again as the server's state
 * changes; an item looked up again (POST /items/{id}/refresh); and an item's possible matches
 * (GET /items/{id}/candidates) and the choice of one, picked or pasted as a link (POST
 * /items/{id}/match, /items/{id}/match-by-link), one request at a time.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { useCallback, useEffect, useState } from "react";

import { idempotent } from "@orpheum/sdk/idempotent";
import { useBackgroundChangesPoller } from "./polling.ts";
import { dataOrThrow, throwIfRefused } from "./problem.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { loadAgain } from "./use-pages.ts";
import { useRequest, type RequestState } from "./use-request.ts";
import { useResource } from "./use-resource.ts";

/** A film or series waiting for a match, as the server sends it. */
export type WaitingItem =
  components["schemas"]["TitleEntryBody"] | components["schemas"]["SeriesEntryBody"];

/** One of an ambiguous item's possible matches. */
export type Candidate = components["schemas"]["CandidateBody"];

/** How many waiting items one request asks for: the most GET /items gives. */
const waitingPageSize = 500;

/** The two lists of what waits, by why. */
export interface WaitingLists {
  readonly ambiguous: readonly WaitingItem[];
  readonly unidentified: readonly WaitingItem[];
}

/** The films and series waiting for a match, both lists, and how to read them again. */
export function useWaitingLists(): [Resource<WaitingLists>, () => void] {
  const { api } = useServices();
  return useResource(
    "items/waiting",
    async (): Promise<WaitingLists> => {
      const [ambiguous, unidentified] = await Promise.all(
        (["ambiguous", "unidentified"] as const).map(async (identification) => {
          // Every page of the list: the page shows them all, and few wait at once (D416 §6).
          const pages = await loadAgain(async (cursor) => {
            const query = {
              identification,
              limit: waitingPageSize,
              ...(cursor === "" ? {} : { cursor }),
            };
            const page = dataOrThrow(await api.GET("/items", { params: { query } }));
            return { items: page.items ?? [], nextCursor: page.nextCursor ?? "" };
          }, Number.POSITIVE_INFINITY);
          return pages.flatMap((page) => page.items);
        }),
      );
      return { ambiguous: ambiguous ?? [], unidentified: unidentified ?? [] };
    },
    { poller: useBackgroundChangesPoller() },
  );
}

/** What waits for an outside host a look again found down (D231 §12), as the server says it. */
type LookAgainWaiting = components["schemas"]["RefreshOutputBody"]["waitingFor"];

/** An item's look again, and how it is going. */
export interface ItemLookAgain {
  /** Looks the item up again; onLooked is told what it waits for, undefined where nothing. */
  readonly lookAgain: (onLooked: (waiting: LookAgainWaiting) => void) => void;
  readonly requestState: RequestState;
}

/** Looking the item itemId up again; describe says why it failed. */
export function useItemLookAgain(
  itemId: number,
  describe: (cause: unknown) => string,
): ItemLookAgain {
  const { api } = useServices();
  const requestState = useRequest(describe);
  const lookAgain = (onLooked: (waiting: LookAgainWaiting) => void): void => {
    requestState.runRequest(async (idempotencyKey) => {
      const answer = dataOrThrow(
        await api.POST("/items/{id}/refresh", {
          params: { path: { id: itemId } },
          ...idempotent(idempotencyKey),
        }),
      );
      onLooked(answer.waitingFor);
    });
  };
  return { lookAgain, requestState };
}

/** What a search of the provider found for an item: the provider, and its candidates. */
type CandidatesAnswer = components["schemas"]["CandidatesOutputBody"];

/** A request's answer, as the SDK gives it: a refusal carries the server's error. */
type RefusableAnswer = Parameters<typeof throwIfRefused>[0];

/** The chooser's requests, what the last search found, and how the running one is going. */
export interface ChooserRequests {
  readonly found: CandidatesAnswer | undefined;
  readonly requestState: RequestState;
  /** Searches for name in year; "" for what the item's own search found. The same every time. */
  readonly search: (name: string, year: number) => void;
  readonly paste: (link: string) => void;
  readonly pick: (provider: string, candidate: Candidate) => void;
}

/**
 * The chooser's requests, one at a time: what the search found, a person's own search, a pasted
 * link, and a pick of a candidate, each of which but the searches chooses the match for the item
 * itemId, onChosen told once it has. describe says why one failed.
 */
function useChooserRequests(
  itemId: number,
  asked: {
    readonly onChosen: () => void;
    readonly describe: (cause: unknown) => string;
  },
): ChooserRequests {
  const { api } = useServices();
  const { onChosen } = asked;
  const [found, setFound] = useState<CandidatesAnswer | undefined>(undefined);
  const requestState = useRequest(asked.describe);
  const { runRequest } = requestState;
  const search = useCallback(
    (name: string, year: number): void => {
      runRequest(async () => {
        const query = name === "" ? {} : { name, year };
        setFound(
          dataOrThrow(
            await api.GET("/items/{id}/candidates", { params: { path: { id: itemId }, query } }),
          ),
        );
      });
    },
    [api, itemId, runRequest],
  );
  const choose = (send: (idempotencyKey: string) => Promise<RefusableAnswer>): void => {
    runRequest(async (idempotencyKey) => {
      throwIfRefused(await send(idempotencyKey));
      onChosen();
    });
  };
  const paste = (link: string): void => {
    choose((idempotencyKey) =>
      api.POST("/items/{id}/match-by-link", {
        params: { path: { id: itemId } },
        body: { link },
        ...idempotent(idempotencyKey),
      }),
    );
  };
  const pick = (provider: string, candidate: Candidate): void => {
    choose((idempotencyKey) =>
      api.POST("/items/{id}/match", {
        params: { path: { id: itemId } },
        body: { provider, providerId: candidate.providerId },
        ...idempotent(idempotencyKey),
      }),
    );
  };
  return { found, requestState, search, paste, pick };
}

/**
 * The chooser's requests (useChooserRequests) as the chooser opens: what the item's own search
 * found is asked for once, when it does.
 */
export function useChooserSearchedOnOpen(
  itemId: number,
  asked: {
    readonly onChosen: () => void;
    readonly describe: (cause: unknown) => string;
  },
): ChooserRequests {
  const requests = useChooserRequests(itemId, asked);
  const { search } = requests;
  useEffect(() => {
    search("", 0);
  }, [search]);
  return requests;
}
