// SPDX-License-Identifier: MPL-2.0

/**
 * The cast this device sends as the Play page works it, apart from what draws it: the cast held
 * through its end, its session joined and how it ended, where its castee last stood, the session
 * this tab hosts, what the cast plays and its moves (D555 §5, §8). The Play page over the castee
 * (play-castee.tsx) reads it.
 */

import type { components, CastSending, TogetherSnapshot } from "@orpheum/sdk";
import { useMemo, useState, type JSX, type ReactNode } from "react";

import { startAtOrResume } from "./router.ts";
import { tabStorage } from "./browser-storage.ts";
import { useRemotePrevious } from "./cast-remote-choices.tsx";
import type { Cast } from "./cast.ts";
import { useCastRequests } from "./cast-requests.ts";
import type { PlaysHereFrom } from "./castee-cast-end.ts";
import type { WorkedSession } from "./castee-target.ts";
import { playsOf, usePlayUpward } from "./play-up.tsx";
import type { SequenceMoves } from "./player-controls.tsx";
import { useServices, useToken } from "./services.ts";
import { useMyCastsReadAgain } from "./my-casts-read.ts";
import { useTitleReadIfAny } from "./title-read.ts";
import { useMembership } from "./together-membership.ts";
import type { AroundFile } from "./around-file.ts";
import type { Resource } from "./use-resource.ts";
import { useTogether } from "./use-together.ts";
import { useLive } from "./page-live.ts";

/** A title's pictures, as its detail names them. */
type ArtBody = components["schemas"]["ArtBody"];
type TitleBody = components["schemas"]["ItemBody"];

/**
 * The cast castId as the live connection says it, and after it ends, as it was last said, so its
 * end is said; undefined until it is said.
 */
export function useHeldCast(castId: number): CastSending | undefined {
  const { sending } = useLive();
  const now = sending?.castId === castId ? sending : undefined;
  const [held, setHeld] = useState<CastSending | undefined>(now);
  if (now !== undefined && now !== held) {
    setHeld(now); // kept as it renders, so it is there once the cast ends
  }
  return now ?? held;
}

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
 * guest's cast is handed the film it started on, and the server leaves it so as the session moves
 * on, its castee following the session itself (cast-ready.tsx; the rework plan's next batch, item 2:
 * the guest's remote named the film it was handed). Every other cast is handed again as its session
 * moves on, so its remote shows the film sent: its session can say the next film before the server
 * hands the cast it, a cast's second film among them (cast.spec.ts).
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
 * Plays the film of the cast's last word here again, from atMs, paused there where isPaused, or from
 * its own start where atMs is undefined, no place being known (D549 §3): on the
 * page shown where it is the page's film (onPlayHere); else on that film's Play page, in this one's
 * place, its address carrying no take-back (isTakenBack): it starts as a place picked (D633).
 * Nothing played on the receiver, the page goes home (D446 §2).
 */
export function usePlaysHere(
  sent: CastSending,
  pageFileId: number,
  onPlayHere: PlaysHereFrom,
): PlaysHereFrom {
  const { navigation } = useServices();
  return (...played) => {
    const [atMs, isPaused = false] = played;
    if (sent.fileId === 0) {
      navigation.replace({ screen: "home" }); // nothing was on: nothing to take on (D446 §2)
    } else if (sent.fileId === pageFileId) {
      onPlayHere(...played);
    } else {
      navigation.replace({
        screen: "play",
        fileId: sent.fileId,
        start: startAtOrResume(atMs), // none known: the film's own start, never 0 (D549 §3)
        shouldPlayHere: true,
        ...(isPaused ? { isPaused: true } : {}),
      });
    }
  };
}

/**
 * The episodes the remote has read the cast's moves to and back to, by their files: what plays after
 * and before each film the cast plays names its episode (useAroundFile), noted as it is read.
 */
export function useEpisodesMovedTo(): {
  readonly note: (around: AroundFile) => void;
  readonly of: (fileId: number) => number | undefined;
} {
  const [episodes] = useState(() => new Map<number, number>());
  return useMemo(
    () => ({
      note: (around) => {
        for (const episode of [around.upNext?.episode, around.previous]) {
          if (episode !== undefined) {
            episodes.set(episode.fileId, episode.itemId);
          }
        }
      },
      of: (fileId) => episodes.get(fileId),
    }),
    [episodes],
  );
}

/** Whether the remote's own connection to the server is lost: any of its sessions reconnecting (D553 §4). */
export function isServerLostIn(sessions: readonly (WorkedSession | undefined)[]): boolean {
  return sessions.some((each) => each?.snapshot?.status === "reconnecting");
}

/**
 * The remote's row of menus (D548 §1), aria-disabled while the receiver is not reached (§9), a
 * press on any opener in it then doing nothing.
 */
export function RemoteButtons(props: {
  readonly isDisabled: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { isDisabled } = props;
  return (
    <div
      className="cast-remote__buttons"
      data-focus-container=""
      aria-disabled={isDisabled ? true : undefined}
      onClickCapture={
        isDisabled
          ? (event) => {
              event.preventDefault();
              event.stopPropagation();
            }
          : undefined
      }
    >
      {props.children}
    </div>
  );
}

/**
 * The remote's ⏮ and ⏭: ⏮ plays the previous episode in the cast (useRemotePrevious), ⏭ moves the
 * cast on to the next, as its Up next does, where one can play next.
 */
export function useRemoteMoves(sent: CastSending, around: AroundFile | undefined): SequenceMoves {
  const { moveOn } = useCastRequests();
  const previous = useRemotePrevious(sent, around?.previous);
  const upNext = around?.upNext;
  if (upNext === undefined || upNext.episode.unavailable !== undefined) {
    return previous;
  }
  return {
    ...previous,
    next: () => {
      moveOn(sent.castId).catch(() => undefined); // the cast goes on as it was
    },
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
} {
  const title = useCastTitle(casts, sent);
  const upward = usePlayUpward(title === undefined ? undefined : playsOf(title), title?.name);
  return { upward: title === undefined ? undefined : upward, art: title?.art };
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
