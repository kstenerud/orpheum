// SPDX-License-Identifier: MPL-2.0

/**
 * A title's detail (GET /items/{id}, readTitle), read under its key (titleKey) so every view of it
 * shares one read: Browse by folder's side panel's still (library-folders.tsx), and the cast's remote's
 * title and art (castee-session.tsx).
 */

import type { components } from "@orpheum/sdk/gen/api";

import { readTitle, titleKey } from "./item-detail.ts";
import type { Resource } from "./resource.ts";
import { useServices } from "./services.ts";
import { useResource, type ResourceOptions } from "./use-resource.ts";

/** A title's detail, as GET /items/{id} answers it for a title. */
export type TitleDetail = components["schemas"]["ItemBody"];

/**
 * The poster drawn of the title, in the bar and full screen's way back, as Home's rows draw it: its
 * own; an episode's, which never has one, its series'. A poster only: a still is 16:9, made in no
 * portrait size, so it is drawn inside the "No poster" card (stillOf), never as the poster.
 */
export function posterOf(title: TitleDetail): string | undefined {
  return title.art.posterSha256 ?? title.episode?.seriesPosterSha256;
}

/**
 * The still a title with no poster shows in its "No poster" card (Poster's stillSha256), as Home's
 * rows show it: an episode's own still, else the frame or backdrop kept for a title with no poster.
 */
export function stillOf(title: TitleDetail): string | undefined {
  return title.art.stillSha256 ?? title.art.noPosterStillSha256;
}

/** The title itemId's detail, read with options, and how to read it again. */
export function useTitleRead(
  itemId: number,
  options?: ResourceOptions<TitleDetail>,
): [Resource<TitleDetail>, () => void] {
  const { api } = useServices();
  return useResource(
    titleKey(itemId),
    async (signal) => await readTitle(api, itemId, signal),
    options,
  );
}

/** The title itemId's detail as useTitleRead reads it, where there is one; undefined, unread, where not. */
export function useTitleReadIfAny(itemId: number | undefined): Resource<TitleDetail | undefined> {
  const { api } = useServices();
  const [title] = useResource(
    itemId === undefined ? "title/none" : titleKey(itemId),
    async (signal) => (itemId === undefined ? undefined : await readTitle(api, itemId, signal)),
  );
  return title;
}
