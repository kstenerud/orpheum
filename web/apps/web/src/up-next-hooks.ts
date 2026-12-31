// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of up-next.tsx, kept apart from its view so that another view layer can take them (D895). */

import { PlayUpwardContext } from "./play-upward.ts";
import type { SequenceMoves } from "./player-control.ts";
import "./play-words.ts";
import { use, useMemo, type RefObject } from "react";
import { isNearItsEnd, type Ending } from "@orpheum/sdk/up-next-lead";
import { isPlayableNext } from "@orpheum/sdk/up-next-offer";
import { sequenceRouteOf, useAroundFile, type Previous, type UpNext } from "./around-file.ts";
import { useCastMoves, type Receiving } from "./cast-receiver-moves.ts";
import type { MediaTracks } from "./input-commands.ts";
import { useCommands } from "./input-told.ts";
import { isChromecastConnecting } from "./google-cast-connecting.ts";
import { useServices } from "./services.ts";
import { useHasPlayed } from "./up-next-offer.ts";
import { parentOf } from "./upward.ts";
import { useVideoStanding, type StandingTaken, type VideoStanding } from "./video-standing.ts";
import type { VideoElement } from "@orpheum/sdk/media-element";

// The card and its count are up-next-card.tsx's, which a castee's Up next draws too (castee-up-next.tsx).

/**
 * What the Play page gives its Up next offer and its previous and next: what plays next and what
 * before, the person's autoplay, and the cast this device receives, while it does.
 */
export interface UpNextOffered {
  readonly upNext: UpNext | undefined;
  readonly previous?: Previous | undefined;
  /** Whether what plays next and before is known: the server answered, or it cannot be read. */
  readonly isNextKnown?: boolean;
  readonly isAutoplayOn: boolean;
  readonly receiving?: Receiving | undefined;
}

/**
 * What the Play page of fileId gives its Up next offer, the same object while nothing changes. What
 * plays next is asked for once its video has played: asked as the page opened, it was one more
 * request beside the first chunks, the playlists and the inits, on a link the first chunks need whole
 * (the efficiency audit's finding 4), for an offer shown at the film's end.
 */
export function useUpNextOffered(
  fileId: number,
  video: VideoElement | null,
  playing: Omit<UpNextOffered, "upNext" | "previous" | "isNextKnown">,
): UpNextOffered {
  const { isAutoplayOn, receiving } = playing;
  // A guest receiver asks it of its cast's film, the one it plays, which the core opens to it (D471 §1).
  const around = useAroundFile(fileId, useHasPlayed(video, fileId));
  const upNext = around?.upNext;
  const previous = around?.previous;
  const isNextKnown = around !== undefined;
  return useMemo(
    () => ({ upNext, previous, isNextKnown, isAutoplayOn, receiving }),
    [upNext, previous, isNextKnown, isAutoplayOn, receiving],
  );
}

/**
 * Whether the film is known to have nothing playing after it: no next episode, or one that cannot
 * be read now, which is not offered (plans/up-next.md §7); false while what plays next is unknown.
 */
export function useIsNothingNext(offered: UpNextOffered | undefined): boolean {
  const { next } = useSequenceMoves(offered);
  return offered?.isNextKnown === true && next === undefined;
}

/**
 * The Play page's leaving for the page above it, its Up's (OverlayBack, D367 §8), as a film's end with
 * nothing next leaves it (the owner, 2026-11-17): back to that page's entry where it is behind, else
 * in the player's place, never a new entry. Undefined on a page with no Up, a cast's receiver's
 * (PlayUpwardContext).
 */
export function useLeavesForThePageAbove(): (() => void) | undefined {
  const { navigation } = useServices();
  const upward = use(PlayUpwardContext);
  const parent = upward === undefined ? undefined : parentOf(upward);
  return parent === undefined
    ? undefined
    : () => {
        navigation.up(parent.to, parent.isIt);
      };
}

/**
 * What the player's previous and next play (D407 §2, §10): the episode before and after this one,
 * each where there is one that can be read now, played the way Up next plays: from 0:00, wherever
 * the person left it, nearly finished too, a Watch Together host's guests put on it there with it
 * (together-host.tsx); a title's own Play and Continue watching resume it (the owner, 2026-12-04: Up
 * next opened a partly watched episode in its middle, "It should have started at the beginning").
 * On a cast's receiver, a guest receiver among them, next moves the cast on, as its Up next does,
 * and previous moves it back, as its caster's ⏮ does (D471 §1).
 */
export function useSequenceMoves(offered: UpNextOffered | undefined): SequenceMoves {
  const { navigation } = useServices();
  const castMoves = useCastMoves();
  const upNext = offered?.upNext?.episode;
  const previous = offered?.previous;
  const receiving = offered?.receiving;
  return useMemo(() => {
    const playing = (episode: Previous | undefined): (() => void) | undefined => {
      const to = sequenceRouteOf(episode);
      return to === undefined
        ? undefined
        : () => {
            navigation.replace(to);
          };
    };
    if (receiving === undefined) {
      return { previous: playing(previous), next: playing(upNext) };
    }
    const movingOn = (): void => {
      castMoves.moveOnOrReady(receiving);
    };
    const movingBack = (): void => {
      castMoves.moveBack(receiving);
    };
    return {
      previous: isPlayableNext(previous) ? movingBack : undefined,
      next: isPlayableNext(upNext) ? movingOn : undefined,
    };
  }, [castMoves, navigation, upNext, previous, receiving]);
}

/**
 * Answers the previous and next commands (a keyboard's media keys, the browser's media controls) by
 * playing the episode before or after this one, where there is one (useSequenceMoves); returns which
 * there are, so the browser's media controls offer only those (hearMediaSeeks).
 */
export function useSequenceCommands(
  offered: UpNextOffered,
): Required<Omit<MediaTracks, "hasSeeks">> {
  return useMovesCommands(useSequenceMoves(offered));
}

/**
 * Answers the previous and next commands by moves, the Play page's own (useSequenceCommands) or a
 * Watch Together guest's ⏮ and ⏭ (D557 §6), where each is given; returns which there are, so the
 * browser's media controls offer only those (hearMediaSeeks).
 */
export function useMovesCommands(moves: SequenceMoves): Required<Omit<MediaTracks, "hasSeeks">> {
  useCommands("document", (detail, event) => {
    if (detail.command !== "previous" && detail.command !== "next") {
      return;
    }
    const move = moves[detail.command];
    if (move !== undefined) {
      event.preventDefault();
      if (!isChromecastConnecting()) {
        move(); // the film on its way to a TV moves nowhere here (D570 §2)
      }
    }
  });
  const hasPrevious = moves.previous !== undefined;
  const hasNext = moves.next !== undefined;
  return useMemo(() => ({ hasPrevious, hasNext }), [hasPrevious, hasNext]);
}

/** The events at which the offer reads where the film stands. */
const endingEvents = ["loadedmetadata", "durationchange", "timeupdate", "seeked", "play", "ended"];

/**
 * The offer's taking of the video's reading, for a film whose credits start at creditsStartMs, where
 * known: drawn again only when it means something new.
 */
function endingTakingOf(creditsStartMs: number | undefined): StandingTaken<Ending> {
  return {
    take: (standing: VideoStanding) => ({
      positionMs: standing.positionMs,
      durationMs: standing.durationMs,
      hasEnded: standing.hasEnded,
      creditsStartMs,
    }),
    isSame: isSameEnding,
    initial: { positionMs: 0, durationMs: 0, hasEnded: false, creditsStartMs },
    isReadAtOnce: false,
  };
}

/**
 * Where the film stands for the offer, its credits at creditsStartMs where known, as the video says
 * it at its own events, from the one reading every hearer of the video takes (useVideoStanding),
 * the bar's too: a video that plays says so within a timeupdate's quarter second.
 */
export function useEnding(
  videoRef: RefObject<HTMLVideoElement | null>,
  creditsStartMs: number | undefined,
): Ending {
  const taking = useMemo(() => endingTakingOf(creditsStartMs), [creditsStartMs]);
  return useVideoStanding(videoRef, endingEvents, taking);
}

/**
 * Whether two readings mean the same to the offer: both far from the end and its credits, where it
 * shows nothing whatever the second (the web client's architecture audit of 2026-11-10,
 * Playback 8); or within a second, the same end.
 */
function isSameEnding(one: Ending, other: Ending): boolean {
  if (!isNearItsEnd(one) && !isNearItsEnd(other)) {
    return true;
  }
  return (
    Math.floor(one.positionMs / 1000) === Math.floor(other.positionMs / 1000) &&
    one.durationMs === other.durationMs &&
    one.hasEnded === other.hasEnded
  );
}
