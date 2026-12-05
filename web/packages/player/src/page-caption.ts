// SPDX-License-Identifier: MPL-2.0

import {
  cueWords,
  simpleLineKey,
  type PlacedLine,
  type SimpleLine,
  type SimpleLines,
} from "./subtitle-styling.ts";

/** A width and a height, in CSS px. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A rectangle inside a video's box, from the box's top left corner, in CSS px. */
export interface Rectangle extends Size {
  readonly left: number;
  readonly top: number;
}

/**
 * Where a video's picture stands in the video's box: the picture, picture.width by picture.height,
 * as large as fits, centred, as a video draws it (object-fit contain, a video's default), black
 * above and below it or beside it. The whole box while the picture's size is not known yet.
 */
export function pictureIn(box: Size, picture: Size): Rectangle {
  if (picture.width <= 0 || picture.height <= 0) {
    return { left: 0, top: 0, width: box.width, height: box.height };
  }
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  const width = picture.width * scale;
  const height = picture.height * scale;
  return { left: (box.width - width) / 2, top: (box.height - height) / 2, width, height };
}

/**
 * The share of the picture's shorter side a caption's letters take, as Chromium and Firefox size
 * their own captions (a twentieth, measured on Silk, Chrome and Firefox, 2026-12-03), so it scales
 * with the picture. A justified constant, a share.
 */
const fontShareOfShortSide = 0.05;

/**
 * The share of the picture's height kept clear under a caption standing on the picture: television's
 * title-safe margin, a twentieth from each edge, for a page that names no other. A justified constant,
 * a share.
 */
const marginShareOfPicture = 0.05;

/** How a page has its caption drawn. */
export interface CaptionLook {
  /** The class its element has, by which the page's stylesheet dresses it. */
  readonly className: string;
  /**
   * The share of the picture's height kept clear under it; a twentieth when the page names none. A
   * Chromecast's is less (the owner, 2026-12-03).
   */
  readonly marginShare?: number | undefined;
  /**
   * A track drawn Simple (D616 §3): its lines placed by `\pos` and those left out; undefined for
   * every line at the foot.
   */
  readonly simple?: SimpleLines | undefined;
}

/**
 * The most of the video's height the page's controls may lift a caption by, from the bottom: a page
 * whose controls cover more still shows the caption, near the top. A justified constant, a share.
 */
const mostCoveredShare = 0.9;

/** Where the page's caption stands in a video's box, in CSS px from the box's top left corner. */
export interface CaptionPlace {
  readonly left: number;
  /** Its width, which its lines wrap within: the picture's. */
  readonly width: number;
  /** Where its bottom edge stands, from the box's top. */
  readonly bottom: number;
  readonly fontSize: number;
}

/**
 * Where the page's caption stands over a video whose box is box and whose picture is picture
 * (D612): across the picture's width, its bottom a margin above the picture's bottom edge, so on a
 * phone held upright it is on the picture, not in the black under it; or, while the page's controls
 * cover clear.coveredShare of the box's height from its bottom, above them, whichever is higher. The
 * margin is clear.marginShare of the picture's height, a twentieth when none is named.
 */
export function captionPlaceIn(
  box: Size,
  picture: Size,
  clear: { readonly coveredShare: number; readonly marginShare?: number | undefined },
): CaptionPlace {
  const { coveredShare, marginShare = marginShareOfPicture } = clear;
  const shown = pictureIn(box, picture);
  const covered = Math.min(Math.max(coveredShare, 0), mostCoveredShare);
  const onPicture = shown.top + shown.height * (1 - marginShare);
  const aboveControls = box.height * (1 - covered);
  return {
    left: shown.left,
    width: shown.width,
    bottom: Math.min(onPicture, aboveControls),
    fontSize: Math.min(shown.width, shown.height) * fontShareOfShortSide,
  };
}

/** The text track a page's caption reads: the cues active now, and a cuechange as they change. */
export interface ActiveCuesTrack extends EventTarget {
  readonly activeCues: Iterable<object> | null;
}

/** Whether a cue is a WebVTT one, which every cue a <track> loads is. */
function isVttCue(cue: object): cue is Pick<VTTCue, "getCueAsHTML"> {
  return "getCueAsHTML" in cue;
}

/**
 * The most lines Simple draws at their places at one moment (D616 §3): four placed lines were
 * measured to cost a Fire TV stick no frames; a fifth at the same moment is left out.
 */
export const mostPlacedLines = 4;

/** A line of the page's caption drawn at its own place (D616 §3), not at the foot. */
interface PlacedCaptionLine {
  readonly element: HTMLElement;
  readonly at: PlacedLine;
}

/** The lines of the page's caption as one cuechange leaves them: at the foot, and at their places. */
interface CueLines {
  readonly atFoot: HTMLElement[];
  readonly placed: PlacedCaptionLine[];
}

/**
 * How simple draws a cue (D616 §3), found by its length and words; undefined, at the foot, for a cue
 * that is not listed or whose text and times the browser does not give.
 */
function simpleLineOfCue(cue: object, simple: SimpleLines | undefined): SimpleLine | undefined {
  if (simple === undefined || !("text" in cue) || typeof cue.text !== "string") {
    return undefined;
  }
  if (!("startTime" in cue) || !("endTime" in cue)) {
    return undefined;
  }
  const { startTime, endTime } = cue;
  if (typeof startTime !== "number" || typeof endTime !== "number") {
    return undefined;
  }
  return simple.get(simpleLineKey((endTime - startTime) * 100, cueWords(cue.text)));
}

/** Whether Simple draws a cue drawn so, placedSoFar lines already placed (D616 §3). */
function isDrawn(drawn: SimpleLine | undefined, placedSoFar: number): boolean {
  if (drawn?.kind === "leftOut") {
    return false;
  }
  return drawn?.kind !== "placed" || placedSoFar < mostPlacedLines;
}

/**
 * The lines of the page's caption, made in page: the words of each cue active on track, a line of
 * its own, in the order the track has them; none while no cue is. With simple, Simple's lines
 * (D616 §3): a cue placed by `\pos` is a line at its place, the first mostPlacedLines of them, and a
 * cue that moves or is a drawing, or a placed one past those, is left out.
 */
function cueLinesOf(
  page: Document,
  track: ActiveCuesTrack,
  simple: SimpleLines | undefined,
): CueLines {
  const lines: CueLines = { atFoot: [], placed: [] };
  for (const cue of track.activeCues ?? []) {
    if (!isVttCue(cue)) {
      continue;
    }
    const drawn = simpleLineOfCue(cue, simple);
    if (!isDrawn(drawn, lines.placed.length)) {
      continue;
    }
    const line = page.createElement("span");
    // The browser's own parse of the cue's text into nodes, never its text taken as markup: a cue's
    // <i> and <b> stay emphasis, and nothing in a subtitle file can make an element that runs or
    // loads anything (the WebVTT parser makes only its few text spans).
    line.append(cue.getCueAsHTML());
    if (drawn?.kind === "placed") {
      lines.placed.push({ element: line, at: drawn.at });
    } else {
      lines.atFoot.push(line);
    }
  }
  return lines;
}

/**
 * Where a placed line's point stands in a video's box, the picture being shown (D616 §3), and how far
 * the line is moved from it, as shares of its own width and height, so its alignment's point is
 * there: `\an`'s numbering, a numeric keypad's.
 */
export function placedLineIn(
  shown: Rectangle,
  at: PlacedLine,
): { readonly left: number; readonly top: number; readonly translate: string } {
  const moved = movedFromPoint(at.alignment);
  return {
    left: shown.left + at.x * shown.width,
    top: shown.top + at.y * shown.height,
    translate: `${String(moved.across * 100)}% ${String(moved.down * 100)}%`,
  };
}

/**
 * How far a line of an alignment is moved from its point, as shares of its own width and height:
 * `\an`'s numbering, a numeric keypad's.
 */
function movedFromPoint(alignment: number): { readonly across: number; readonly down: number } {
  const column = (alignment - 1) % 3; // 0 left, 1 centre, 2 right
  const row = Math.floor((alignment - 1) / 3); // 0 bottom, 1 middle, 2 top
  return { across: [0, -0.5, -1][column] ?? -0.5, down: [-1, -0.5, 0][row] ?? -1 };
}

/**
 * How far a placed line's box is moved to lie on the picture shown (D616 §3): the page's caption is
 * larger than most signs' own lettering, so a line at its author's point can run past an edge, where
 * nobody reads it. A box wider or taller than the picture keeps its left or top edge on it.
 */
export function movedOntoPicture(
  shown: Rectangle,
  box: Rectangle,
): { readonly across: number; readonly down: number } {
  // How far a span of a length starting at start moves to lie in the room from an edge.
  const within = (start: number, length: number, edge: { from: number; room: number }): number =>
    Math.max(edge.from, Math.min(start, edge.from + edge.room - length)) - start;
  return {
    across: within(box.left, box.width, { from: shown.left, room: shown.width }),
    down: within(box.top, box.height, { from: shown.top, room: shown.height }),
  };
}

/** Puts each placed line at its point on the picture shown in video's box, the caption's size. */
function placeLines(
  placed: readonly PlacedCaptionLine[],
  video: HTMLVideoElement,
  shown: Rectangle & { readonly fontSize: number },
): void {
  for (const line of placed) {
    const point = placedLineIn(shown, line.at);
    line.element.style.translate = point.translate;
    line.element.style.width = "max-content";
    line.element.style.maxWidth = `${String(shown.width)}px`;
    line.element.style.fontSize = `${String(shown.fontSize)}px`;
    // Measured once it has its size: its box by its point, then moved onto the picture.
    const width = line.element.offsetWidth;
    const height = line.element.offsetHeight;
    const moved = movedFromPoint(line.at.alignment);
    const onto = movedOntoPicture(shown, {
      left: point.left + moved.across * width,
      top: point.top + moved.down * height,
      width,
      height,
    });
    line.element.style.left = `${String(video.offsetLeft + point.left + onto.across)}px`;
    line.element.style.top = `${String(video.offsetTop + point.top + onto.down)}px`;
  }
}

/**
 * Draws a cuechange's lines: those at the foot in caption, hidden while there are none, and each
 * placed one an element after it, of its class and `<class>--placed`, in place of those placed
 * before, which it removes. Returns the placed lines' elements, not yet put at their places.
 */
function drawLines(
  caption: HTMLElement,
  lines: CueLines,
  before: readonly PlacedCaptionLine[],
): PlacedCaptionLine[] {
  caption.replaceChildren(...lines.atFoot);
  caption.toggleAttribute("hidden", lines.atFoot.length === 0);
  for (const line of before) {
    line.element.remove();
  }
  const placed = lines.placed.map((line) => {
    const own = caption.ownerDocument.createElement("div");
    own.className = `${caption.className} ${caption.className}--placed`;
    own.setAttribute("aria-hidden", "true");
    own.append(line.element);
    return { element: own, at: line.at };
  });
  caption.after(...placed.map((line) => line.element));
  return placed;
}

/** The page's own caption over a video (D612), and how to move it above the controls or remove it. */
export interface PageCaption {
  /**
   * The page's controls cover this share of the video's height from its bottom, 0 when they hide:
   * the caption stands above them while they do.
   */
  readonly setCoveredShare: (share: number) => void;
  readonly remove: () => void;
}

/**
 * Draws the cues active on track as the page's own caption over video, an element beside it in its
 * positioned box (D612): text, not a layer over the picture, which on a Fire TV stick in Silk costs
 * frames as JASSUB's canvas did (idiosyncrasies.md). It is placed by captionPlaceIn as the video's
 * box, its picture's size and the controls' cover change, never each frame; and its words change at
 * each cuechange, the offset already in the cues' times. It takes no pointer and no focus, and is
 * hidden from a screen reader: the page's caption repeats what the film says to those who cannot
 * hear it, as the browser's own captions are not read out either. In the video's own fullscreen
 * nothing the page draws is seen, and the browser shows the track instead (FullscreenCaptions). The
 * element has look's class, by which the page's stylesheet dresses it, its lines spans in it.
 *
 * With look.simple, a track drawn Simple (D616 §3): a cue placed by `\pos` is an element of its own, of
 * the same class and `<class>--placed`, its point at its place on the picture, at most
 * mostPlacedLines at once, the caption's size and look; it stays where it is put while the controls
 * show. A cue that moves or is a drawing is left out. Every other cue is a line at the foot, as without.
 */
export function drawPageCaption(
  video: HTMLVideoElement,
  track: ActiveCuesTrack,
  look: CaptionLook,
): PageCaption {
  const element = video.ownerDocument.createElement("div");
  element.className = look.className;
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  video.after(element);
  let coveredShare = 0;
  let placed: PlacedCaptionLine[] = [];
  const place = (): void => {
    const box = { width: video.clientWidth, height: video.clientHeight };
    const picture = { width: video.videoWidth, height: video.videoHeight };
    const at = captionPlaceIn(box, picture, {
      coveredShare,
      marginShare: look.marginShare,
    });
    // Against the box the video and the caption both stand in, the stage.
    element.style.left = `${String(video.offsetLeft + at.left)}px`;
    element.style.top = `${String(video.offsetTop + at.bottom)}px`;
    element.style.width = `${String(at.width)}px`;
    element.style.fontSize = `${String(at.fontSize)}px`;
    placeLines(placed, video, { ...pictureIn(box, picture), fontSize: at.fontSize });
  };
  const onCueChange = (): void => {
    placed = drawLines(element, cueLinesOf(video.ownerDocument, track, look.simple), placed);
    if (placed.length > 0) {
      place();
    }
  };
  track.addEventListener("cuechange", onCueChange);
  // The picture's size arrives with the metadata, and changes with a quality of another shape.
  video.addEventListener("loadedmetadata", place);
  video.addEventListener("resize", place);
  const observer = typeof ResizeObserver === "function" ? new ResizeObserver(place) : undefined;
  observer?.observe(video);
  // The box both stand in: a resize that moves the video in it without resizing it moves the caption.
  if (video.offsetParent !== null) {
    observer?.observe(video.offsetParent);
  }
  place();
  onCueChange();
  return {
    setCoveredShare: (share) => {
      if (share !== coveredShare) {
        coveredShare = share;
        place();
      }
    },
    remove: () => {
      track.removeEventListener("cuechange", onCueChange);
      video.removeEventListener("loadedmetadata", place);
      video.removeEventListener("resize", place);
      observer?.disconnect();
      element.remove();
      for (const line of placed) {
        line.element.remove();
      }
    },
  };
}
