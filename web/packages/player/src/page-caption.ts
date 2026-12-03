// SPDX-License-Identifier: MPL-2.0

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
 * The lines of the page's caption, made in page: the words of each cue active on track, a line of
 * its own, in the order the track has them; none while no cue is.
 */
function cueLinesOf(page: Document, track: ActiveCuesTrack): HTMLElement[] {
  const lines: HTMLElement[] = [];
  for (const cue of track.activeCues ?? []) {
    if (!isVttCue(cue)) {
      continue;
    }
    const line = page.createElement("span");
    // The browser's own parse of the cue's text into nodes, never its text taken as markup: a cue's
    // <i> and <b> stay emphasis, and nothing in a subtitle file can make an element that runs or
    // loads anything (the WebVTT parser makes only its few text spans).
    line.append(cue.getCueAsHTML());
    lines.push(line);
  }
  return lines;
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
 */
export function drawPageCaption(
  video: HTMLVideoElement,
  track: ActiveCuesTrack,
  look: CaptionLook,
): PageCaption {
  const page = video.ownerDocument;
  const element = page.createElement("div");
  element.className = look.className;
  element.setAttribute("aria-hidden", "true");
  element.hidden = true;
  video.after(element);
  let coveredShare = 0;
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
  };
  const onCueChange = (): void => {
    const lines = cueLinesOf(page, track);
    element.replaceChildren(...lines);
    element.hidden = lines.length === 0;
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
    },
  };
}
