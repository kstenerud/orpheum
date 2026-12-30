// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of film-player.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./play-words.ts";
import type { PlaybackFailure } from "@orpheum/player";
import type { TFunction } from "i18next";
import { useCallback, type ComponentType, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { usePlaybackFailure, type FailedPlayback, type TellMediaBack } from "./playback-failure.ts";
import type { FilmParts } from "./film-parts.ts";

/** What a page draws over or under the video: a component, given the film's parts as its props. */
export type FilmPiece = ComponentType<FilmParts>;

/**
 * What a page holds around the stage and what it draws under it, given the film's parts and those
 * pieces as children: what the pieces over and under the video read, as a context.
 */
type FilmSurround = ComponentType<FilmParts & { readonly children: ReactNode }>;

/**
 * How a page composes the player: whether the video shows its own controls and plays at once, what
 * its failure is about (FailedPlayback), and what it draws over the video, inside its stage,
 * and under it. Each piece is a component of the page's own, stable across renders, which reads
 * what else it needs from the page's context. A page that keeps one video for every film gives it;
 * else each film makes its own.
 */
export interface FilmComposition extends FailedPlayback {
  readonly hasControls: boolean;
  readonly isAutoPlay: boolean;
  /** Told, with where the video stood, that its film can be read again after it could not. */
  readonly onMediaBack?: TellMediaBack | undefined;
  readonly over?: FilmPiece;
  readonly under?: FilmPiece;
  /** What holds the stage and what is under it, for both pieces to read; nothing when undefined. */
  readonly around?: FilmSurround;
  readonly keptVideo?: HTMLVideoElement | undefined;
  /** Whether what fails is kept from the viewer, as while the page opens a lost playback again. */
  readonly isFailureHidden?: boolean;
  /**
   * Told what failed, in the viewer's words as its note says it, whether or not the note shows: a
   * playback the Play page readies out of sight to take over from the one playing is dropped on it,
   * the one playing carrying on (play-handover.ts).
   */
  readonly onFailed?: ((told: string) => void) | undefined;
  /**
   * Whether the film is offered to AirPlay (D473) whatever its controls: a Watch Together guest by
   * link's player, which shows controls only where their link's rights give them (D519 §1).
   * Undefined, the player with controls alone offers it.
   */
  readonly isOfferedToAirPlay?: boolean | undefined;
}

/**
 * What failed of a film on its ladder, in the viewer's words, and the way its playback says so, told
 * to the server beside the page's words (usePlaybackFailure).
 */
export function useLadderFailure(
  composition: FilmComposition,
  videoRef: RefObject<HTMLVideoElement | null>,
): {
  readonly failure: string | undefined;
  readonly onFailed: (seen: PlaybackFailure, whatFailed?: string) => void;
} {
  const { t } = useTranslation();
  const [failure, setFailure] = usePlaybackFailure(composition, {
    onMediaBack: composition.onMediaBack,
    videoRef,
  });
  const onFailed = useCallback(
    (seen: PlaybackFailure, whatFailed?: string) => {
      setFailure(playbackFailureText(t, seen), seen, whatFailed);
    },
    [setFailure, t],
  );
  return { failure, onFailed };
}

/** Why a video could not play, in the viewer's words, by the player's code for it. */
export function playbackFailureText(t: TFunction, failure: PlaybackFailure): string {
  return t(`play.failure.${failure}`);
}
