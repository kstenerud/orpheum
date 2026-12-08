// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import { createContext, useMemo, useRef, type Context, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { useTellsOffered, type OfferPlace } from "./convenience-area.tsx";
import { askedByOf, seekAheadOf } from "./seek-ahead.ts";
import { isOnTelevision } from "./input-mode.ts";
import { OfferCard } from "./offer-card.tsx";
import { useVideoStanding, type StandingTaken } from "./video-standing.ts";
import {
  isInside,
  skipEvents,
  useFocusAsItIsDrawn,
  useSkippedCommercials,
  useSkipShowing,
  type MediaSegment,
} from "./segments-skip.ts";

// A segment and its skip's showing, which a cast's skip (cast-segments.tsx) reads too.
export { isInside, skipShownAloneMs, useSkipShowing, type MediaSegment } from "./segments-skip.ts";

/** No segments: a file with none known, and a page that plays none. */
const noSegments: readonly MediaSegment[] = [];

/**
 * The segments of the file the Play page plays (StartPlaybackOutputBody's segments), which its skip,
 * its commercials and its Up next read; none outside a Play page.
 */
export const SegmentsContext: Context<readonly MediaSegment[]> =
  createContext<readonly MediaSegment[]>(noSegments);

/** The segments a decision gives, none where it gives null. */
export function segmentsOf(given: readonly MediaSegment[] | null): readonly MediaSegment[] {
  return given ?? noSegments;
}

/** A segment the player offers to skip, and its button's words (D82: intro, recap, preview, credits). */
export const skipWords = {
  intro: "playerControls.skipIntro",
  recap: "playerControls.skipRecap",
  preview: "playerControls.skipPreview",
  credits: "playerControls.skipCredits",
} as const;

/** The type of a segment the player offers to skip. */
type SkipType = keyof typeof skipWords;

/** A segment the player offers to skip. */
export type SkippedSegment = MediaSegment & { readonly type: SkipType };

export function isSkipOffered(segment: MediaSegment): segment is SkippedSegment {
  return segment.type in skipWords;
}

/** Where the file's credits start: the SDK's, which a Chromecast's Up next reads too (D546). */
export { creditsStartOf } from "@orpheum/sdk";

/** The skip's taking of the video's reading among skipped: the segment it is inside, by its place. */
function skipTakingOf(skipped: readonly SkippedSegment[]): StandingTaken<number | undefined> {
  return {
    take: (standing, video) => {
      // Not before the video has a frame where it stands: until then it reads 0:00, before the
      // resume's seek to where the person left it (the player's play-video-events.ts), and a film resumed
      // past its intro showed Skip intro a moment (the owner, 2026-11-23).
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
        return undefined;
      }
      const index = skipped.findIndex((segment) => isInside(segment, standing.atMs));
      return index === -1 ? undefined : index;
    },
    isSame: (one, other) => one === other,
    initial: undefined,
    isReadAtOnce: true,
  };
}

/**
 * The skip over the film (D82; b1.md Phase C): while an intro, a recap, a preview or credits plays,
 * "Skip intro" (and its kind), an OfferCard pressed itself, with no ✕ (D538 §1), whose press seeks
 * to the segment's end. It shows on its own for
 * skipShownAloneMs as the segment starts, told the overlay as an offer (onOffered), which then shows
 * it with the rest hidden; after that it shows while the controls do, and in the bar under the film
 * while the segment plays. On a television it takes focus as it shows where nothing else has it, so
 * OK presses it, never from another control. A seek out of the segment, past its end or before its
 * start, hides it, as its press does. Credits are left to Up next where isCreditsLeftToUpNext.
 */
export function SkipOffer(
  props: OfferPlace & {
    readonly videoRef: RefObject<HTMLVideoElement | null>;
    readonly segments: readonly MediaSegment[];
    /** Whether Up next takes Skip credits' place: the episode has a next one. */
    readonly isCreditsLeftToUpNext: boolean;
  },
): JSX.Element | null {
  const { t } = useTranslation();
  const { videoRef, segments, isCreditsLeftToUpNext } = props;
  const skipped = useMemo(
    () =>
      segments.filter(
        (segment): segment is SkippedSegment =>
          isSkipOffered(segment) && !(isCreditsLeftToUpNext && segment.type === "credits"),
      ),
    [segments, isCreditsLeftToUpNext],
  );
  const taking = useMemo(() => skipTakingOf(skipped), [skipped]);
  const at = useVideoStanding(videoRef, skipEvents, taking);
  const { isPressed, isAlone, press } = useSkipShowing(at);
  const segment = at === undefined || isPressed ? undefined : skipped[at];
  const isShown = segment !== undefined;
  useTellsOffered(isShown && isAlone, props.onOffered);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useFocusAsItIsDrawn(isShown && isOnTelevision(), buttonRef);
  if (segment === undefined) {
    return null;
  }
  const skip = (): void => {
    press();
    const video = videoRef.current;
    if (video !== null) {
      seekAheadOf(video).aim(segment.endMs, 0, askedByOf("skip", segment.type));
    }
  };
  return (
    <OfferCard
      words={t(skipWords[segment.type])}
      onTake={skip}
      takeRef={buttonRef}
      isAsTallAsWithAStill
    />
  );
}

/**
 * Skips each commercial of the file as the film comes to it, once in the playback (D82;
 * plans/media-segments.md: a commercial skips itself): seeking back into one plays it. The Play
 * page's, which leads its film; a Watch Together guest follows the host's skip.
 */
export function SkipsCommercials(props: {
  readonly video: HTMLVideoElement | null;
  readonly segments: readonly MediaSegment[];
}): null {
  useSkippedCommercials(props.video, props.segments);
  return null;
}
