// SPDX-License-Identifier: MPL-2.0

/**
 * One's own link to Trakt (D610; plans/trakt.md), as the Trakt card shows and changes it: read
 * (GET /me/trakt) often while a link is being made and by the background poller otherwise; and
 * starting a link, cancelling one, unlinking and answering the offer at linking (D622 §9).
 */

import { useMemo, useState } from "react";

import {
  answerTraktHistoryOffer,
  cancelTraktLink,
  getTraktLink,
  startTraktLink,
  unlinkTrakt,
  type TraktLink,
} from "./accounts.ts";
import { newIdempotencyKey } from "@orpheum/sdk/idempotent";
import { shownAndEveryPoller, useBackgroundChangesPoller } from "./polling.ts";
import { useServices } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/** The key one's own Trakt link is read by. */
const traktLinkKey = "trakt-link";

/**
 * How often the card reads a link being made, in milliseconds: the interval Trakt's device flow
 * gives the server for asking it.
 */
const pendingLinkReadEveryMs = 5000;

/**
 * The poller of a link being made: every pendingLinkReadEveryMs while the page shows, and at once
 * when its tab comes back from trakt.tv. The background poller, backed off to its longest wait by
 * the time a person had answered there, left the card on its code after they refused (the owner on
 * staging, 2026-12-05).
 */
const pendingLinkPoller = shownAndEveryPoller(pendingLinkReadEveryMs);

/**
 * One's own Trakt link and how to read it again: read by pendingLinkPoller while it is being made,
 * and by the background poller otherwise.
 */
export function useTraktLink(): [Resource<TraktLink>, () => void] {
  const { api } = useServices();
  const backgroundPoller = useBackgroundChangesPoller();
  const [isPending, setIsPending] = useState(false);
  const resource = useResource(traktLinkKey, () => getTraktLink(api), {
    poller: isPending ? pendingLinkPoller : backgroundPoller,
  });
  const [link] = resource;
  const isReadPending = link.state === "loaded" && link.value.state === "pending";
  if (isPending !== isReadPending) {
    setIsPending(isReadPending);
  }
  return resource;
}

/** The changes one makes to one's Trakt link; each fails with why the server refused it. */
export interface TraktLinkChanges {
  /** Starts linking, under a key of its own: the code to enter, and where. */
  readonly start: () => Promise<TraktLink>;
  /** Stops linking: the code is forgotten. */
  readonly cancel: () => Promise<void>;
  /** Unlinks, answering whether Trakt revoked the link. */
  readonly unlink: () => Promise<boolean>;
  /** Answers the offer at linking, to send what was watched before or not (D622 §9). */
  readonly answerOffer: (isSend: boolean) => Promise<TraktLink>;
}

/** The changes one makes to one's own Trakt link, on the app's server. */
export function useTraktLinkChanges(): TraktLinkChanges {
  const { api } = useServices();
  return useMemo(
    () => ({
      start: () => startTraktLink(api, newIdempotencyKey()),
      cancel: () => cancelTraktLink(api),
      unlink: () => unlinkTrakt(api),
      answerOffer: (isSend) => answerTraktHistoryOffer(api, isSend),
    }),
    [api],
  );
}
