// SPDX-License-Identifier: MPL-2.0

/**
 * What plays after a file and before it, as the server says it (GET /files/{id}/up-next): read
 * apart from the Up next offer (up-next.tsx), which draws over the player and loads it, so the
 * cast's remote does not wait on hls.js (the web client's architecture audit of 2026-11-10,
 * Playback 2). The remote reads it once for its ⏮ and its Up next; a title's page reads none, its
 * own answer carrying it (D477 §2).
 */

import type { components } from "@orpheum/sdk/gen/api";
import { isPlayableNext } from "@orpheum/sdk/up-next-offer";
import { createContext, use, useMemo, useState, type Context } from "react";

import { firstPlayableFile } from "./first-playable.ts";
import { titleKey } from "./item-detail.ts";
import { dataOrThrow } from "./problem.ts";
import { fromTheStart, type Route } from "./router.ts";
import { useServices } from "./services.ts";
import { heldAnswer, useResource } from "./use-resource.ts";

type TitleDetail = components["schemas"]["ItemBody"];

/** What plays after a file, as the server offers it (GET /files/{id}/up-next). */
export type UpNext = components["schemas"]["UpNextBody"];

/** What plays before a file, its previous in the sequence (GET /files/{id}/up-next, D407 §2). */
export type Previous = components["schemas"]["NextUpBody"];

/** What plays after fileId and before it, each undefined where nothing does. */
export interface AroundFile {
  readonly upNext: UpNext | undefined;
  readonly previous: Previous | undefined;
}

/**
 * The title the Play page's file was opened from (its route's itemId), undefined where none was
 * named: one file's bytes filed both as a film and as an episode play as the episode from its
 * series, and what plays around it is the episode's (B0 question 20).
 */
export const OpenedAsContext: Context<number | undefined> = createContext<number | undefined>(
  undefined,
);

/** The title the Play page's file was opened from (OpenedAsContext). */
export function useOpenedAs(): number | undefined {
  return use(OpenedAsContext);
}

/**
 * The title the Play page was opened from (useOpenedAs), as the tab held its read (titleKey) as the
 * page opened at it, undefined where it held none: read once for each title, as the page opens, and
 * kept as state, since what the tab holds changes with no drawing (D650 §3).
 */
export function useTitleOpenedFrom(): TitleDetail | undefined {
  const openedAs = useOpenedAs();
  const [read, setRead] = useState(() => ({ openedAs, title: heldTitle(openedAs) }));
  if (read.openedAs !== openedAs) {
    setRead(() => ({ openedAs, title: heldTitle(openedAs) }));
  }
  return read.openedAs === openedAs ? read.title : undefined;
}

/** The read of the title openedAs the tab holds, if any. */
function heldTitle(openedAs: number | undefined): TitleDetail | undefined {
  return openedAs === undefined ? undefined : heldAnswer<TitleDetail>(titleKey(openedAs));
}

/**
 * What plays after fileId and before it, undefined while unknown; asked for once isAsked, nothing
 * before, as the title it was opened from (OpenedAsContext). Until its read answers, it is what that
 * title's read held by the tab says of it (aroundOfTitle), where it says it. Where it cannot be read, nothing plays
 * after it nor before, as a next episode that cannot be read now is not offered (plans/up-next.md §7).
 */
export function useAroundFile(fileId: number, isAsked: boolean): AroundFile | undefined {
  const { api } = useServices();
  const openedAs = use(OpenedAsContext);
  const asItem = openedAs === undefined ? "" : `/as/${String(openedAs)}`;
  const [around] = useResource(
    `up-next/${String(fileId)}${asItem}${isAsked ? "" : "/not-yet"}`,
    async (): Promise<AroundFile | undefined> => {
      if (!isAsked) {
        return undefined;
      }
      const query = openedAs === undefined ? {} : { query: { item: openedAs } };
      const answer = dataOrThrow(
        await api.GET("/files/{id}/up-next", { params: { path: { id: fileId }, ...query } }),
      );
      return { upNext: answer.upNext ?? undefined, previous: answer.previous ?? undefined };
    },
  );
  // The same object while shown, as its readers' effects hear a change by it (play-castee.tsx).
  const fromTitle = useMemo(() => aroundOfTitle(fileId, openedAs), [fileId, openedAs]);
  if (around.state === "failed") {
    return nothingAround;
  }
  return (around.state === "loaded" ? around.value : undefined) ?? fromTitle;
}

/**
 * What plays after fileId and before it as the title opened as, openedAs, says it, where the tab
 * holds that title's read (titleKey) and fileId is its first playable file: an episode's own read
 * carries what GET /files/{id}/up-next answers for that file (D477 §2). The Play page knows its
 * Previous and Next from its first draw, until its own read answers; it asked again for what the
 * title's page had just been told (the owner, 2026-11-28).
 */
function aroundOfTitle(fileId: number, openedAs: number | undefined): AroundFile | undefined {
  const title = heldTitle(openedAs);
  if (title?.episode === undefined || firstPlayableFile(title) !== fileId) {
    return undefined;
  }
  return { upNext: title.upNext ?? undefined, previous: title.previous ?? undefined };
}

/** What is around a file whose sequence cannot be read: nothing. */
const nothingAround: AroundFile = { upNext: undefined, previous: undefined };

/**
 * The Play page's route of episode, the one before or after a file, played the way Up next plays
 * it: from 0:00, wherever the person left it (D407 §2, §10); none where there is none, or it cannot
 * be read now (isPlayableNext).
 */
export function sequenceRouteOf(
  episode: Previous | undefined,
): Extract<Route, { screen: "play" }> | undefined {
  if (episode === undefined || !isPlayableNext(episode)) {
    return undefined;
  }
  return { screen: "play", fileId: episode.fileId, itemId: episode.itemId, start: fromTheStart };
}
