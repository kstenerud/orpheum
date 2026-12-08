// SPDX-License-Identifier: MPL-2.0

import "./poster.css";

import type { ArtSize } from "@orpheum/sdk";
import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Clapperboard, PosterClock } from "./icons.tsx";
import { againUrl, sourceSetOf, useArtShown } from "./art-shown.ts";

/**
 * Whether an item of kind with this poster shows its 16:9 picture alone in the poster's place, with
 * no "No poster" card: an other video with no poster, wherever it is drawn, the place deciding only
 * its centring and size. A film or series with none shows the "No poster" card with its still in it
 * (Poster). The owner, 2026-11-16: *"If it's type other, it displays only the screenshot if there's
 * no poster"* (D496).
 */
export function isPictureAlone<
  Item extends { readonly kind: string; readonly posterSha256?: string | undefined },
>(item: Item): item is Item & { readonly kind: "other" } {
  return item.kind === "other" && item.posterSha256 === undefined;
}

/**
 * A poster, or a named blank where there is none, or where its image does not load: one not yet
 * made in the sizes for screens answers "no such image" (the owner, Fire TV, 2026-10-25: a series'
 * seasons showed broken images while their art waited its turn). The card's own text names the item.
 * A blank for an image that did not load asks for it again (useArtShown), and shows it once made.
 * A film or series with no poster but a still, its backdrop or a frame of its video, shows the still
 * in the blank's top half, the blank's own mark below it (the owner, 2026-10-27; D362 §2); a poster
 * shown takes its place. An other video with no poster is never drawn as one (isPictureAlone): with
 * nothing to show, it shows this blank in its picture's 16:9 shape (WideNoPoster; D497).
 */
export function Poster(props: {
  readonly sourceSha256: string | undefined;
  readonly stillSha256?: string | undefined;
  /**
   * Whether it is drawn at a poster tile's width (posterTileSizes), so the browser picks the smallest
   * size that fills it; a title page's larger poster, not one, asks for portrait-m alone.
   */
  readonly isTile?: boolean;
}): JSX.Element {
  const shown = useArtShown(props.sourceSha256, "portrait-m");
  if (shown.url === undefined) {
    const hasStill = props.stillSha256 !== undefined;
    return (
      <span
        className={hasStill ? "poster poster--blank poster--with-still" : "poster poster--blank"}
        aria-hidden="true"
      >
        {hasStill ? <Still sourceSha256={props.stillSha256} className="poster__still" /> : null}
        <Clapperboard />
        <NoPosterCaption />
      </span>
    );
  }
  const image = (
    <img
      className="poster"
      src={shown.url}
      {...(props.isTile === true
        ? { srcSet: shown.srcSetOf(tileSizes), sizes: posterTileSizes }
        : {})}
      alt={""}
      loading="lazy"
      decoding="async"
      width={240}
      height={360}
      onError={shown.onError}
      {...(props.isTile === true ? { onLoad: shown.onDrawn } : {})}
    />
  );
  // A tile's image is drawn over a clock until it loads, then the clock goes: a list read whole lays
  // out every card at once, and the images arrive after. Gone, not covered: the faded clock is its
  // own layer, painted over the image (the owner, 2026-11-11), and a dimmed image is seen through.
  // The image stays the one element when the clock goes, so it is not drawn again.
  return props.isTile === true ? (
    <>
      {shown.isDrawn ? null : (
        <span className="poster-waiting" aria-hidden="true">
          <PosterClock />
        </span>
      )}
      {image}
    </>
  ) : (
    image
  );
}

/**
 * "No poster", under a blank poster. Its own, so a poster that has one mounts no translation: each
 * builds react-i18next a copy of the i18n object, a third of a page of cards' render on the Fire TV
 * (2026-11-11).
 */
function NoPosterCaption(): JSX.Element {
  const { t } = useTranslation();
  return <span className="poster__caption">{t("common.noPoster")}</span>;
}

/**
 * The "No poster" card in a 16:9 picture's shape, Poster's blank drawn wide: an other video's place
 * with nothing to show yet, or whose picture does not load (the owner, 2026-11-16: *"an "other"
 * video shows one in the shape of a screenshot"*; D497).
 */
function WideNoPoster(props: { readonly className: string }): JSX.Element {
  return (
    <span className={`poster poster--blank poster--wide ${props.className}`} aria-hidden="true">
      <Clapperboard />
      <NoPosterCaption />
    </span>
  );
}

/**
 * A season's or an episode's still, or a blank of its size where there is none or its image does
 * not load, as a poster's (Poster). A picture shown alone in a poster's place, an other video's
 * (isPictureAlone), a Continue Watching row's, an episode's in its season's list or Up Next's, marks
 * its blank as a missing poster, in its shape (isNoPosterMarked; WideNoPoster; D497).
 */
export function Still(props: {
  readonly sourceSha256: string | undefined;
  readonly className: string;
  /** Whether its blank is the "No poster" card in the still's shape: a picture shown alone (D497). */
  readonly isNoPosterMarked?: boolean;
}): JSX.Element {
  const shown = useArtShown(props.sourceSha256, "landscape-s");
  if (shown.url === undefined) {
    return props.isNoPosterMarked === true ? (
      <WideNoPoster className={props.className} />
    ) : (
      <span className={props.className} aria-hidden="true" />
    );
  }
  return (
    <img
      className={props.className}
      src={shown.url}
      alt={""}
      loading="lazy"
      decoding="async"
      onError={shown.onError}
    />
  );
}

/**
 * A title page's wide art, its backdrop or its still, in size, and nothing while it is not made yet:
 * the page shows no broken image (the owner, 2026-10-26: "the banner is a broken link"), and the art
 * is asked for again and shown once made, as a poster is. An other video's picture in its poster's
 * place shows the "No poster" card in its shape instead of nothing (isNoPosterMarked; D497).
 */
export function WideArt(props: {
  readonly sourceSha256: string | undefined;
  readonly size: ArtSize;
  readonly className: string;
  /** Whether its blank is the "No poster" card in the art's shape: an other video's (D497). */
  readonly isNoPosterMarked?: boolean;
  /** Told the picture as it has loaded, before it is painted. */
  readonly onLoaded?: (image: HTMLImageElement) => void;
}): JSX.Element | null {
  const shown = useArtShown(props.sourceSha256, props.size);
  if (shown.url === undefined) {
    return props.isNoPosterMarked === true ? <WideNoPoster className={props.className} /> : null;
  }
  return (
    <img
      className={props.className}
      src={shown.url}
      alt={""}
      decoding="async"
      onLoad={(event) => props.onLoaded?.(event.currentTarget)}
      onError={shown.onError}
    />
  );
}

/**
 * The widths a poster tile is drawn at: --size-poster-min at each of tokens.css's breakpoints, the
 * wider of it and browse.css's. A row's poster is that wide, a grid's a little wider at most (its
 * columns share out what is left of the row). A justified constant, as phoneWidthQuery is: a
 * stylesheet's lengths, which an img's sizes cannot read.
 */
export const posterTileSizes = "(min-width: 1200px) 10.5rem, (min-width: 600px) 8.5rem, 6.75rem";

/**
 * Asks for a tile's art before its card is drawn, at a low priority, as the card will ask for it: a
 * poster by the same srcset and sizes, so the browser picks the very size the card's img will and
 * finds it kept; a still at landscape-s. The image is never put on the page. Dropping it (src "")
 * stops a load still under way.
 */
export function tileArtAhead(
  sourceSha256: string,
  kind: "poster" | "still",
  done: () => void,
): HTMLImageElement {
  const image = new Image();
  image.fetchPriority = "low";
  image.decoding = "async";
  image.onload = done;
  image.onerror = done;
  if (kind === "poster") {
    image.sizes = posterTileSizes;
    image.srcset = sourceSetOf(sourceSha256, tileSizes, 0);
    image.src = againUrl(sourceSha256, "portrait-m", 0);
  } else {
    image.src = againUrl(sourceSha256, "landscape-s", 0);
  }
  return image;
}

/** A poster tile's sizes to choose from, by their widths in pixels (D212; nodeproto/artwork.go). */
const tileSizes: readonly (readonly [ArtSize, number])[] = [
  ["portrait-s", 240],
  ["portrait-m", 480],
];
