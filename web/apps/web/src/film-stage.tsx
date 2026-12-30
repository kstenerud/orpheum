// SPDX-License-Identifier: MPL-2.0

import type { JSX, ReactNode, RefObject } from "react";

import { FilmLengthContext, useAnsweredFilmLength } from "./answered-film-length.ts";
import { useFilmShapeStyle, FilmShapeContext, type PictureSize } from "./film-stage-hooks.ts";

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
