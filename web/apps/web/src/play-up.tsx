// SPDX-License-Identifier: MPL-2.0

import { use, useMemo, type JSX, type ReactNode } from "react";

import { useTitleOpenedFrom } from "./around-file.ts";
import { useBackTarget } from "./input-told.ts";
import { PlayItemContext, PlayLeavingContext, PlayUpwardContext } from "./play-upward.ts";

import { BackArrow } from "./player-back.tsx";

import { titlePageOf } from "./play-way-back.ts";
import type { Route } from "./router.ts";
import { layoutNow } from "./layout-decision.ts";
import { useHasControlsOverThePicture } from "./upright.ts";
import { parentOf, type Upward } from "./upward.ts";

import { useEpisodePlayed, useTitleNotedInPlace } from "./play-noted.ts";
import { playsOf, usePlayUpward, type Plays, useOverlaysWayBackFilm } from "./play-up-hooks.ts";

/**
 * The Play page's top. Off a television no ← and no name are drawn above or over the film (P4): the
 * way back is the bar's, given its film (play-way-back.ts, D787 §4), and the film's name stays as
 * the page's h1 for a screen reader alone. A television, whose remote's Back with nothing of the
 * app behind goes up as the Up does, keeps its name above the picture. While the playback opens,
 * no film drawn and no way back handed the bar yet, the page keeps its ← with the name inside it
 * (isOpening). Notes an episode played,
 * whose series' page shows its season when returned to (D367 §9).
 */
function PlayBack(props: {
  readonly upward: Upward;
  readonly plays: Plays;
  readonly heading: string | undefined;
  readonly isOpening: boolean;
}): JSX.Element | null {
  useEpisodePlayed(props.plays);
  const parent = parentOf(props.upward);
  const isTelevision = layoutNow().form === "television";
  if (props.isOpening && !isTelevision) {
    return <BackArrow parent={parent} heading={props.heading} />;
  }
  const seen = isTelevision ? "play__title" : "play__title play__title--unseen";
  return (
    <>
      {isTelevision ? <UpByTheRemote up={parent?.to ?? { screen: "home" }} /> : null}
      {props.heading === undefined ? null : <h1 className={seen}>{props.heading}</h1>}
    </>
  );
}

/**
 * The Play page's top, over children, the player, whose overlay finds its Up by PlayUpwardContext:
 * its ← and the film's name where the controls lie under the film; neither where the overlay
 * draws them over the picture, so the page has one ← (R41); a cast's receiver shows neither
 * (D337 §3). Notes on the page's history entry its title's page, which Back or Forward shows in its place.
 * isOpening: the playback opens, no overlay drawn yet, so the top holds the ← in every layout.
 */
export function PlayTop(props: {
  readonly plays: Plays;
  readonly titleName: string | undefined;
  readonly isOwn: boolean;
  readonly isOpening?: boolean;
  readonly children: ReactNode;
}): JSX.Element {
  const { plays, titleName, isOwn } = props;
  const upward = usePlayUpward(plays, titleName);
  useTitleNotedInPlace(plays?.itemId);
  const isOpening = props.isOpening === true;
  const isOverlaid = useHasControlsOverThePicture() && !isOpening;
  // A television's name gives way to its overlay; elsewhere it is for a screen reader alone (P4).
  const heading = isOverlaid && layoutNow().form === "television" ? undefined : titleName;
  const top = isOwn ? (
    <PlayBack upward={upward} plays={plays} heading={heading} isOpening={isOpening} />
  ) : null;
  return (
    <>
      {isATopRow(top !== null && heading !== undefined, isOpening) ? (
        <div className="play__top">{top}</div>
      ) : (
        top
      )}
      {isOwn ? (
        <PlayContexts upward={upward} itemId={plays?.itemId}>
          {props.children}
        </PlayContexts>
      ) : (
        props.children
      )}
    </>
  );
}

/** The player's way up and the title it plays, for its overlay (PlayUpwardContext, PlayItemContext). */
function PlayContexts(props: {
  readonly upward: Upward;
  readonly itemId: number | undefined;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <PlayUpwardContext value={props.upward}>
      <PlayItemContext value={props.itemId}>{props.children}</PlayItemContext>
    </PlayUpwardContext>
  );
}

/** Whether a named top is drawn as a row above the picture: a television's, or the ← while opening. */
function isATopRow(isNamed: boolean, isOpening: boolean): boolean {
  return isNamed && (layoutNow().form === "television" || isOpening);
}

/**
 * The Play page's top while its playback opens, over children: the title the page was opened from,
 * as the tab holds its read from the title's page (titleKey), names the film and its way up from the
 * first frame, where the page drew a lone "Loading…" until the playback said them (the owner,
 * 2026-11-28); read once, as the page opens (useTitleOpenedFrom). Children alone where the tab holds no such title, or the page plays no film of its
 * own (a cast's receiver, isOwn false).
 */
export function OpeningTop(props: {
  readonly isOwn: boolean;
  readonly children: ReactNode;
}): ReactNode {
  const title = useTitleOpenedFrom();
  const plays = useMemo(() => (title === undefined ? undefined : playsOf(title)), [title]);
  return title === undefined || !props.isOwn ? (
    props.children
  ) : (
    <PlayTop plays={plays} titleName={title.name} isOwn isOpening>
      {props.children}
    </PlayTop>
  );
}

/** Tells a remote's Back where up is, with no control to show: a television's player. */
function UpByTheRemote(props: { readonly up: Route }): null {
  useBackTarget(props.up);
  return null;
}

/**
 * The overlay's way out and what plays (R51; D367 §6, §8; D407 §1): the player's one ← (BackArrow),
 * up to the page above what plays; a remote's Back hides the overlay first (D407 §5, Q5), and while
 * Up next shows, a press on it puts that away instead (the owner, 2026-11-23). Given isFilmNamed,
 * full screen's (P9): ‹, the title's poster and its two lines, its name and wayBackLine's, once the
 * title is read (or as the page's session names it, PlayWayBackFilmContext); the bare ← until then,
 * and on a television's top row. A guest's asks before they leave (PlayLeavingContext), with no page
 * above it, onQuestionOpenChange told as it asks. Nothing on a cast's receiver.
 */
export function OverlayBack(props: {
  readonly isFilmNamed?: boolean;
  /** Told as a guest's question to leave opens and closes (BackArrow's onQuestionOpenChange). */
  readonly onQuestionOpenChange?: ((isOpen: boolean) => void) | undefined;
}): JSX.Element | null {
  const upward = use(PlayUpwardContext);
  const itemId = use(PlayItemContext);
  const film = useOverlaysWayBackFilm(props.isFilmNamed === true, itemId);
  const leaving = use(PlayLeavingContext);
  const parent = upward === undefined ? undefined : parentOf(upward);
  if (leaving !== undefined && upward !== undefined) {
    return (
      <BackArrow
        parent={parent}
        isOverTheFilm
        film={film}
        leaving={leaving}
        onQuestionOpenChange={props.onQuestionOpenChange}
      />
    );
  }
  if (parent === undefined) {
    return null;
  }
  // Its film named, in two as the bar's (D789, D793): ‹ goes back, the poster and lines open the
  // title's page.
  const info = film === undefined ? undefined : titlePageOf(itemId);
  return <BackArrow parent={parent} isOverTheFilm film={film} info={info} />;
}
