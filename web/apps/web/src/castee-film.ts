// SPDX-License-Identifier: MPL-2.0

/**
 * The film a cast this device sends plays, as its remote and the bar of what plays elsewhere show it
 * (play-castee.tsx, now-playing-read.ts): the film its session moved a guest's cast on to, its
 * title, and the session this tab hosts, whose controls the cast's remote works (D555 §5, D364 §11).
 * Apart from the remote's own parts (castee-session.tsx), which hold the player's choices of sound
 * and subtitles: the bar, drawn on every page, loads no player (home-imports.test.ts).
 */

import type { components } from "@orpheum/sdk/gen/api";
import type { CastSending } from "@orpheum/sdk/live-messages";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { tabStorage } from "./browser-storage.ts";
import type { Cast } from "./cast.ts";
import type { WorkedSession } from "./castee-target.ts";
import { useMyCastsReadAgain } from "./my-casts-read.ts";
import { playsOf, usePlayUpward } from "./play-up-hooks.ts";
import { useToken } from "./services.ts";
import { useTitleReadIfAny } from "./title-read.ts";
import { useMembership } from "./together-membership.ts";
import type { Resource } from "./use-resource.ts";
import { useTogether } from "./use-together.ts";

/** A title's pictures, as its detail names them. */
type ArtBody = components["schemas"]["ArtBody"];

type TitleBody = components["schemas"]["ItemBody"];

/** A cast as its remote shows it: as sent, or on the film its session moved on to (filmOn). */
export type CastOn = CastSending & {
  /** The title its film plays as, where the session names it or the remote read it; else undefined. */
  readonly itemId?: number | undefined;
};

/**
 * Whether the cast's session, as snapshot says it, is a Watch Together session the cast is a guest's
 * in: its welcome heard (memberId) and its caster not the session's host. A cast alone is in its own
 * session of one, its caster that session's host, and a host's cast is in their Watch Together
 * session as its host (the core's together/cast.go, openAlone and moveIntoPart); a guest's cast takes
 * the guest's part there.
 */
function isAGuestsCast(snapshot: TogetherSnapshot | undefined): boolean {
  return snapshot?.memberId !== undefined && !snapshot.isHost;
}

/**
 * The cast sent as its remote shows it: as sent, but for a guest's cast in a Watch Together session
 * (isAGuestsCast) whose session plays another film than the one sent, on the session's film, its
 * title the session's or the episode the remote read for it (episodeOf), its length unknown. A
 * guest's cast is handed the session's film again as the session puts one on (the together hub's
 * castsMoveAlong), but its session says it first, and a cast handed it by ids alone is named by the
 * guest's rights, which may name none (the rework plan's next batch, item 2: the guest's remote named
 * the film it was handed). Every other cast is handed again as its session moves on, so its remote
 * shows the film sent: its session can say the next film before the server hands the cast it, a
 * cast's second film among them (cast.spec.ts).
 */
export function filmOn(
  sent: CastSending,
  snapshot: TogetherSnapshot | undefined,
  episodeOf: (fileId: number) => number | undefined,
): CastOn {
  const group = snapshot?.group;
  if (
    group === undefined ||
    !isAGuestsCast(snapshot) ||
    sent.fileId === 0 ||
    group.fileId === 0 ||
    group.fileId === sent.fileId
  ) {
    return sent;
  }
  return {
    ...sent,
    fileId: group.fileId,
    itemName: "",
    durationMs: 0,
    itemId: group.itemId ?? episodeOf(group.fileId),
  };
}

/**
 * The cast's title as its remote shows it: the player's way up to it (usePlayUpward), and its art;
 * neither while it is read.
 */
export function useRemoteTitle(
  casts: Resource<readonly Cast[]>,
  sent: CastOn,
): {
  readonly upward: ReturnType<typeof usePlayUpward> | undefined;
  readonly art: ArtBody | undefined;
  /** The title's item, where read: the film the bar names as this device's (D787 §1). */
  readonly itemId: number | undefined;
  /** Its poster as Home's rows draw it, an episode's its series' (D876), where read. */
  readonly posterSha256: string | undefined;
  /** The still its "No poster" card shows where it has no poster (stillOf), where read. */
  readonly stillSha256: string | undefined;
} {
  const title = useCastTitle(casts, sent);
  const upward = usePlayUpward(title === undefined ? undefined : playsOf(title), title?.name);
  return {
    upward: title === undefined ? undefined : upward,
    art: title?.art,
    itemId: title?.id,
    posterSha256: title === undefined ? undefined : title.art.posterSha256,
    stillSha256: title === undefined ? undefined : title.art.noPosterStillSha256,
  };
}

/**
 * The title the cast sent plays as its film: the cast's item, as the server's list of this device's
 * casts names it (casts, the cast's session's read), read again under its file where the cast has
 * moved on since that read, else the cast's own itemId (a guest's cast the session moved on, filmOn), then
 * the title's detail, as its Title page reads it (readTitle). Undefined while read, or where the
 * cast names no title.
 */
function useCastTitle(casts: Resource<readonly Cast[]>, sent: CastOn): TitleBody | undefined {
  const itemId = useCastItemId(casts, sent.castId, sent.fileId) ?? sent.itemId;
  const title = useTitleReadIfAny(itemId);
  return title.state === "loaded" ? title.value : undefined;
}

/** The item the cast castId plays as fileId (useCastTitle); undefined while read, or where it names none. */
function useCastItemId(
  casts: Resource<readonly Cast[]>,
  castId: number,
  fileId: number,
): number | undefined {
  // The cast's session's read, which the cast started here handed its answer (D478): a reader of its
  // own would ask the server again, the handed answer taken by the first. Read again only for
  // another film.
  const firstCast = sentCastIn(casts, castId);
  const isFirstFilm = firstCast === undefined || firstCast.fileId === fileId;
  const again = useMyCastsReadAgain(castId, isFirstFilm ? undefined : fileId);
  const cast = sentCastIn(isFirstFilm ? casts : again, castId);
  return cast?.fileId === fileId && cast.itemId !== 0 ? cast.itemId : undefined;
}

/** The cast castId this device sends, as the list read says it; undefined while read, or without it. */
function sentCastIn(casts: Resource<readonly Cast[]>, castId: number): Cast | undefined {
  return casts.state === "loaded"
    ? casts.value.find((each) => each.castId === castId && each.isSender)
    : undefined;
}

/**
 * The Watch Together session this tab hosts, joined as a panel, whose controls the cast's remote
 * works while it is on (D364 §11); undefined while this tab hosts none.
 */
export function useHostedPanel(): WorkedSession | undefined {
  const token = useToken();
  const hosting = useMembership(tabStorage, "host");
  const hosted = useTogether({
    credential: hosting?.credential,
    sessionToken: token,
    role: "panel",
  });
  return hosting === undefined ? undefined : hosted;
}
