// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of film-stage.tsx, kept apart from its view so that another view layer can take them (D895). */

import { createContext, use, type CSSProperties } from "react";

/** A picture's size as the server probed it; 0 where it is not known. */
export interface PictureSize {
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

/**
 * The stage's style carrying the film's shape to its video (film-player.css's --film-shape): the
 * shape the video keeps until it knows its own, which then governs (aspect-ratio's auto), so a
 * picture whose pixels are not square, which the probe does not say, is still drawn whole.
 */
export function useFilmShapeStyle(): CSSProperties | undefined {
  const shape = use(FilmShapeContext);
  if (shape === undefined || shape.width <= 0 || shape.height <= 0) {
    return undefined;
  }
  const style: CSSProperties & { readonly "--film-shape": string } = {
    "--film-shape": `auto ${String(shape.width)} / ${String(shape.height)}`,
  };
  return style;
}
