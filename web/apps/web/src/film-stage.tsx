// SPDX-License-Identifier: MPL-2.0

import {
  createContext,
  use,
  useLayoutEffect,
  type CSSProperties,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";

import { tellFilmLength } from "./video-standing.ts";

/** A picture's size as the server probed it; 0 where it is not known. */
interface PictureSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The shape the film being played has, as its playback's answer says its file's picture is
 * (tracks.filePicture): its stage draws at it before the browser has read the video, where a
 * video without it is 300 × 150 and the stage, the controls over it and the lines under it moved as
 * the film's size arrived (the late-redraws audit's finding 2; the owner, 2026-11-28: the server
 * already knows it). Undefined for a stage with no playback's answer, or a size not known.
 */
export const FilmShapeContext: React.Context<PictureSize | undefined> = createContext<
  PictureSize | undefined
>(undefined);

/** How long the film being played is, in milliseconds, as its playback's answer says; 0 for none. */
const FilmLengthContext: React.Context<number> = createContext(0);

/** What a playback's answer says of its film before the video does: its picture's size, its length. */
export function FilmAsAnswered(props: {
  readonly picture: PictureSize | undefined;
  readonly durationMs: number;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <FilmShapeContext value={props.picture}>
      <FilmLengthContext value={props.durationMs}>{props.children}</FilmLengthContext>
    </FilmShapeContext>
  );
}

/**
 * Tells the video in videoRef the film's length as its playback answered it (tellFilmLength), before
 * anything that draws by its standing first reads it.
 */
function useAnsweredFilmLength(videoRef: RefObject<HTMLVideoElement | null> | undefined): void {
  const durationMs = use(FilmLengthContext);
  useLayoutEffect(() => {
    const video = videoRef?.current ?? null;
    if (video !== null) {
      tellFilmLength(video, durationMs);
    }
  }, [videoRef, durationMs]);
}

/**
 * The stage's style carrying the film's shape to its video (film-player.css's --film-shape): the
 * shape the video keeps until it knows its own, which then governs (aspect-ratio's auto), so a
 * picture whose pixels are not square, which the probe does not say, is still drawn whole.
 */
function useFilmShapeStyle(): CSSProperties | undefined {
  const shape = use(FilmShapeContext);
  if (shape === undefined || shape.width <= 0 || shape.height <= 0) {
    return undefined;
  }
  const style: CSSProperties & { readonly "--film-shape": string } = {
    "--film-shape": `auto ${String(shape.width)} / ${String(shape.height)}`,
  };
  return style;
}

/** The box a film plays in: the stage, its video in the film's shape where its playback says one. */
export function FilmStage(props: {
  /** The stage's video, told the film's length as its playback answered it. */
  readonly videoRef?: RefObject<HTMLVideoElement | null>;
  readonly children?: ReactNode;
}): JSX.Element {
  useAnsweredFilmLength(props.videoRef);
  return (
    <div className="film-player__stage" style={useFilmShapeStyle()}>
      {props.children}
    </div>
  );
}

/**
 * The black box a film plays in, before any does: the stage's size, with no video in it, and what
 * the page draws over it.
 */
export function EmptyStage(props: { readonly children?: ReactNode }): JSX.Element {
  return <div className="film-player__stage film-player__stage--empty">{props.children}</div>;
}
