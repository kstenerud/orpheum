// SPDX-License-Identifier: MPL-2.0

import { noteForTheLog } from "@orpheum/sdk/problem";

/** A box on the page, in CSS pixels. */
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The box the picture fills inside element, a video element's box on the page whose picture is
 * videoWidth by videoHeight, shown whole and centred (object-fit: contain); the element's box itself
 * while the picture's size is not known.
 */
export function pictureBoxOf(element: Box, videoWidth: number, videoHeight: number): Box {
  if (videoWidth <= 0 || videoHeight <= 0 || element.width <= 0 || element.height <= 0) {
    return element;
  }
  const scale = Math.min(element.width / videoWidth, element.height / videoHeight);
  const width = videoWidth * scale;
  const height = videoHeight * scale;
  return {
    x: element.x + (element.width - width) / 2,
    y: element.y + (element.height - height) / 2,
    width,
    height,
  };
}

/** How far, in CSS pixels, two boxes' edges may stand apart and still be the same box: rounding. */
const sameWithinPx = 1;

/** Whether two boxes differ by more than rounding. */
function isBoxDifferent(one: Box, other: Box): boolean {
  return (
    Math.abs(one.x - other.x) > sameWithinPx ||
    Math.abs(one.y - other.y) > sameWithinPx ||
    Math.abs(one.width - other.width) > sameWithinPx ||
    Math.abs(one.height - other.height) > sameWithinPx
  );
}

/** box written as "x,y width×height", rounded to whole pixels. */
function said(box: Box): string {
  return `${String(Math.round(box.x))},${String(Math.round(box.y))} ${String(Math.round(box.width))}×${String(Math.round(box.height))}`;
}

/**
 * Notes for the core's log (note, noteForTheLog by default) each time the styled subtitles' canvas,
 * JASSUB's, comes to stand on another box than video's picture: once per difference, not per look.
 * Looks as the canvas or the video is resized and as the picture's size is known; a styled line was
 * seen placed off the picture on the owner's Fire TV (the 12-12 batch), and this says the two boxes
 * where it happens again. Returns the stopping.
 */
export function noteCanvasOffThePicture(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  note: (line: string) => void = noteForTheLog,
): () => void {
  let lastNoted = "";
  const look = (): void => {
    const element = video.getBoundingClientRect();
    const picture = pictureBoxOf(element, video.videoWidth, video.videoHeight);
    const shown = canvas.getBoundingClientRect();
    if (!isBoxDifferent(shown, picture)) {
      lastNoted = "";
      return;
    }
    const line = `the styled subtitles' canvas stands at ${said(shown)}, the picture at ${said(picture)}`;
    if (line !== lastNoted) {
      lastNoted = line;
      note(line);
    }
  };
  // A look waits a turn, for JASSUB's own resize of its canvas at the same change to be done first.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lookSoon = (): void => {
    clearTimeout(timer);
    timer = setTimeout(look, 0);
  };
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(lookSoon) : undefined;
  observer?.observe(canvas);
  observer?.observe(video);
  video.addEventListener("resize", lookSoon);
  video.addEventListener("loadedmetadata", lookSoon);
  return () => {
    clearTimeout(timer);
    observer?.disconnect();
    video.removeEventListener("resize", lookSoon);
    video.removeEventListener("loadedmetadata", lookSoon);
  };
}
