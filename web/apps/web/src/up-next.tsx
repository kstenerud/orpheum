// SPDX-License-Identifier: MPL-2.0

import "./up-next.css";
import "./play-words.ts";

import {
  createContext,
  use,
  useMemo,
  useRef,
  useState,
  type Context,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";
import { creditsStartOf } from "@orpheum/sdk/up-next-lead";

import { CasteeUpNext } from "./castee-up-next.tsx";
import type { PlaybackTarget } from "./playback-target.ts";
import type { UpNext } from "./around-file.ts";
import { useWarmsUpNext } from "./film-warm-up.ts";
import type { FilmPiece } from "./film-player-hooks.ts";
import { useAtTheEndWithNothingNext } from "./film-end.ts";
import { OverTheFilm, PageControls } from "./page-controls.tsx";
import { usePlayerSeen } from "./player-seen.ts";
import { useVideoTarget } from "./video-target.ts";
import { StillWatching } from "./still-watching.tsx";
import { segmentsOf, SegmentsContext, SkipOffer, SkipsCommercials } from "./segments.tsx";
import { useServices } from "./services.ts";
import { UpNextCard } from "./up-next-card.tsx";
import { useOfferChoice } from "./up-next-choice.ts";
import { useAutoplay, useChoiceOfPresses, useTellsShown } from "./up-next-offer.ts";
import { useFocusAsItShows, useTellsOffered, type OfferPlace } from "./offer-place.ts";
import type { MediaSegment } from "./segments-skip.ts";
import type { FilmParts } from "./film-parts.ts";
import type { OfferPiece } from "./convenience-area.tsx";
import {
  type UpNextOffered,
  useSequenceMoves,
  useLeavesForThePageAbove,
  useEnding,
} from "./up-next-hooks.ts";

/** The Play page's Up next, which the offer drawn over its film reads. */
export const UpNextContext: Context<UpNextOffered | undefined> = createContext<
  UpNextOffered | undefined
>(undefined);

/**
 * What the Play page gives the offers over its film (PlayersOffers): its Up next (UpNextContext) and
 * the segments of its file (SegmentsContext), whose commercials skip themselves as video plays them.
 */
export function PlaysOffered(props: {
  readonly offered: UpNextOffered | undefined;
  readonly segments: readonly MediaSegment[] | null;
  readonly video: HTMLVideoElement | null;
  readonly children: ReactNode;
}): JSX.Element {
  const segments = useMemo(() => segmentsOf(props.segments), [props.segments]);
  return (
    <UpNextContext value={props.offered}>
      <SegmentsContext value={segments}>
        <SkipsCommercials video={props.video} segments={segments} />
        {props.children}
      </SegmentsContext>
    </UpNextContext>
  );
}

/**
 * Leaves the player as its film ends with nothing playing after it, whatever the person's autoplay
 * (the owner, 2026-11-17), so no press at its end plays it again: for the page above it, its Up's
 * (OverlayBack, D367 §8), a film's page or an episode's own; back to that page's entry where it is
 * behind, else in the player's place, never a new entry, as Up leaves it. Nothing on a cast's
 * receiver, whose page has no Up (PlayUpwardContext): its cast is made ready instead
 * (cast-receiver.tsx).
 */
export function LeavesAtTheEnd(props: {
  readonly video: HTMLVideoElement | null;
  /** Whether nothing is known to play after the film (useIsNothingNext). */
  readonly isNothingNext: boolean;
}): null {
  useAtTheEndWithNothingNext(props.video, props.isNothingNext, useLeavesForThePageAbove());
  return null;
}

/**
 * The Up next offer over the film, from the page's UpNextContext; nothing where nothing plays next.
 * On a cast's receiver it is shown and counts, but presses there are Take back control's: its film
 * is the cast's next episode, which the remote follows (D337's §9 answers, Q4). In the overlay's
 * convenience area it is told where it is (OfferPlace). As it shows, the next episode is warmed up
 * (useWarmsUpNext), so its start is fetched before it plays (the owner's request, 2026-11-11). It
 * shows and counts from the credits where the file has a credits segment (SegmentsContext; D139),
 * on a cast's receiver too, whose remote and Chromecast twin read the same segments, so all three
 * show and go together, as the player does locally (D546).
 */
export function UpNextOver(props: FilmParts & OfferPlace): JSX.Element | null {
  const offered = use(UpNextContext);
  const segments = use(SegmentsContext);
  const { next } = useSequenceMoves(offered);
  const upNext = offered?.upNext;
  const isHere = offered?.receiving === undefined;
  const warmUpNext = useWarmsUpNext(upNext?.episode, isHere);
  // Read at the video's own events alone: the offer reads where it stands itself (UpNextOffer).
  const target = useVideoTarget(props.videoRef, true);
  if (upNext === undefined || next === undefined) {
    return null; // a next episode that cannot be read now is not offered (plans/up-next.md §7)
  }
  return (
    <TargetUpNext
      key={upNext.episode.fileId}
      target={target}
      upNext={upNext}
      isAutoplayOn={offered?.isAutoplayOn ?? false}
      creditsStartMs={creditsStartOf(segments)}
      isOverlayFull={props.isOverlayFull}
      onOffered={props.onOffered}
      onShown={warmUpNext}
      onPlay={next}
    />
  );
}

/**
 * Up next over the playback target (D555 §8), the one the Play page and the cast's remote draw: the
 * next episode offered near the target's end, from its credits where creditsStartMs says where they
 * start, and onPlay, how the page moves on to it (the sequence's next here, the cast moved on to it
 * there). Over the video here, where it stands is read off the video at its own events, and the offer
 * counts down with autoplay on, asks Still watching, and Back puts it away (UpNextOffer); over a
 * castee, where the session says it stands, no count, and ✕ puts it away on this device alone, the
 * remote's page having no Back (CasteeUpNext, D548 §3).
 */
export function TargetUpNext(
  props: OfferPlace & {
    readonly target: PlaybackTarget;
    readonly upNext: UpNext;
    readonly creditsStartMs: number | undefined;
    readonly onPlay: () => void;
    /** Whether autoplay counts the offer down, over the video here. */
    readonly isAutoplayOn?: boolean | undefined;
    /** Told each time the offer comes to show over the video here, to warm the next one up. */
    readonly onShown?: (() => void) | undefined;
  },
): JSX.Element | null {
  const { target, upNext, creditsStartMs, onPlay } = props;
  const { choices } = target;
  if (choices.kind === "castee") {
    return (
      <CasteeUpNext
        target={target}
        upNext={upNext}
        creditsStartMs={creditsStartMs}
        onPlay={onPlay}
      />
    );
  }
  return (
    <UpNextOffer
      upNext={upNext}
      isAutoplayOn={props.isAutoplayOn ?? false}
      creditsStartMs={creditsStartMs}
      videoRef={choices.videoRef}
      isOverlayFull={props.isOverlayFull}
      onOffered={props.onOffered}
      onShown={props.onShown}
      onPlay={onPlay}
    />
  );
}

/**
 * What the Play page draws over its film: the player's full-screen overlay while full screen, the
 * Up next offer in its convenience area and ⏮ ⏭ in its row (D407 §3, page-controls.tsx), nothing
 * over the video otherwise (D407 §9). A television's or a cast's receiver's stage is put full
 * screen as it opens (D338 §5); a computer's film answers a mouse's click and double click.
 */
export function overTheFilm(hasTelevisionControls: boolean): FilmPiece {
  return hasTelevisionControls ? OverlayOpeningFullScreen : OverlayOnAComputer;
}

/** A television's overlay, the page's offers and ⏮ ⏭ in it, its stage full screen as it opens. */
function OverlayOpeningFullScreen(props: FilmParts): JSX.Element {
  const moves = useSequenceMoves(use(UpNextContext));
  return <OverTheFilm {...props} shouldOpenFullScreen offer={PlayersOffers} moves={moves} />;
}

/** A computer's and a phone's overlay, the page's offers and ⏮ ⏭ in it, and the film's clicks. */
function OverlayOnAComputer(props: FilmParts): JSX.Element {
  const moves = useSequenceMoves(use(UpNextContext));
  return <OverTheFilm {...props} hasPressesOnTheFilm offer={PlayersOffers} moves={moves} />;
}

/**
 * The player's controls under the film outside full screen, every device's (D407 §9,
 * page-controls.tsx); the page's offers are over the picture (OverTheFilm, P21).
 */
export function ControlsUnderTheFilm(props: FilmParts): JSX.Element | null {
  const moves = useSequenceMoves(use(UpNextContext));
  return <PageControls {...props} moves={moves} />;
}

/**
 * The Play page's offers over its film, one at a time (D82; plans/media-segments.md): Skip intro,
 * recap, preview or credits while one of those segments plays (SkipOffer), and Up next or Still
 * watching near the end (UpNextOver), which takes the place of Skip credits on an episode with a next
 * one, and of any skip while it shows. The overlay is told an offer shows while either does. A cast's
 * receiver offers no skip: its presses are Take back control's (plans/up-next.md §8).
 */
export function PlayersOffers(props: FilmParts & OfferPlace): JSX.Element {
  const offered = use(UpNextContext);
  const { next } = useSequenceMoves(offered);
  return (
    <SkipOrUpNext
      {...props}
      isSkipHere={offered?.receiving === undefined}
      isCreditsLeftToUpNext={next !== undefined}
      upNext={UpNextOver}
    />
  );
}

/**
 * The offers over a film, one at a time: Skip intro, recap, preview or credits from the file's
 * segments (SegmentsContext) where isSkipHere, while one of those plays (SkipOffer), its press seeking
 * the video past it; and upNext, which takes the place of Skip credits where isCreditsLeftToUpNext,
 * and of any skip while it shows. The overlay is told an offer shows while either does. The Play
 * page's (PlayersOffers) and a Watch Together guest's (GuestsOffers), whose seek the group follows.
 */
export function SkipOrUpNext(
  props: FilmParts &
    OfferPlace & {
      readonly isSkipHere: boolean;
      /** Whether Up next takes Skip credits' place: an episode plays next. */
      readonly isCreditsLeftToUpNext: boolean;
      readonly upNext: OfferPiece;
    },
): JSX.Element {
  const segments = use(SegmentsContext);
  const [isSkipOffered, setIsSkipOffered] = useState(false);
  const [isNextOffered, setIsNextOffered] = useState(false);
  useTellsOffered(isSkipOffered || isNextOffered, props.onOffered);
  const { isSkipHere, isCreditsLeftToUpNext, upNext: UpNextPiece, ...film } = props;
  return (
    <>
      {isSkipHere && !isNextOffered ? (
        <SkipOffer
          videoRef={props.videoRef}
          segments={segments}
          isCreditsLeftToUpNext={isCreditsLeftToUpNext}
          onOffered={setIsSkipOffered}
        />
      ) : null}
      <UpNextPiece {...film} onOffered={setIsNextOffered} />
    </>
  );
}

/** What the Up next offer is given: where it is, what it offers, and what it tells. */
interface UpNextOfferParts extends OfferPlace {
  readonly upNext: UpNext;
  readonly isAutoplayOn: boolean;
  /** Where the film's credits start, where a segment says so: the offer shows and counts from it. */
  readonly creditsStartMs?: number | undefined;
  /** Whether it is pressed here; not, it shows its words alone, with nothing to press. */
  readonly isPressable?: boolean;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** Told each time the offer comes to show, once each time. */
  readonly onShown?: (() => void) | undefined;
  readonly onPlay: () => void;
}

/**
 * The offer itself: "Up next: S1E3 · ‹name›" with its still, a button that plays it, near the end and
 * on the end screen; with autoplay on, counting down from the end and then playing it. Any press
 * stops the count and leaves the offer; Back or Escape puts it away, the film playing on, but where
 * all of the overlay shows, whose first Back hides it (D407 §5); so does the player's own Back's
 * first press, its next leaving (it has no ✕: the owner, 2026-11-23); a click elsewhere stops the
 * count. It takes focus as the film ends, and as it shows where nothing else has it, so OK presses
 * it.
 */
export function UpNextOffer(props: UpNextOfferParts): JSX.Element | null {
  const ending = useEnding(props.videoRef, props.creditsStartMs);
  const { isShown, isCounting, setChoice } = useOfferChoice(ending, props);
  useTellsShown(isShown, props.onShown);
  const playRef = useRef<HTMLButtonElement>(null);
  const isPressable = props.isPressable !== false;
  const isPlayerSeen = usePlayerSeen(props.videoRef);
  const { isAsking, secondsLeft } = useAutoplay(
    { isCounting, isPlayerSeen },
    isPressable,
    props.onPlay,
  );
  const isAnswered = isPressable && !isAsking;
  useChoiceOfPresses({
    isShown: isShown && isAnswered,
    isCounting: isCounting && isAnswered,
    isBackLeft: props.isOverlayFull === true,
    playRef,
    onChoice: setChoice,
  });
  useFocusAsItShows(isShown && isAnswered, ending.hasEnded, playRef);
  const { navigation } = useServices();
  if (!isShown) {
    return null;
  }
  const dismiss = (): void => {
    setChoice({ isDismissed: true, isCancelled: true });
  };
  if (isAsking) {
    return (
      <StillWatching
        onContinue={props.onPlay}
        onStop={() => {
          dismiss();
          navigation.back();
        }}
      />
    );
  }
  return (
    <UpNextCard
      upNext={props.upNext}
      secondsLeft={isCounting ? secondsLeft : undefined}
      play={isPressable ? { onPlay: props.onPlay, playRef } : undefined}
    />
  );
}
