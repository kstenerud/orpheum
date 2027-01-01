// SPDX-License-Identifier: MPL-2.0

import {
  useRef,
  useState,
  type ComponentProps,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";

import "./phone-player.css";

import { ConvenienceArea, type OfferPiece } from "./convenience-area.tsx";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { OverlayBack } from "./play-up.tsx";
import type { FilmParts } from "./film-parts.ts";
import type { PlayerSource } from "./playback-target.ts";
import { PlayerHandOver } from "./player-hand-over.tsx";
import { PadMenus, PadTimeline, RemotePad } from "./remote-pad.tsx";
import { TalkingFace } from "./talking-face-shown.tsx";

/**
 * The way up, the film named, and the pill, at the panel's top where the controls lie under the film:
 * what the overlay carries over the picture, no bar being drawn on a Play page (D913 §2).
 */
export function PanelsWayBack(): JSX.Element {
  return (
    <>
      <OverlayBack isFilmNamed />
      <NowPlayingPill isCompact />
    </>
  );
}

/** The pad's own props beside its target and whether it takes a press (RemotePad). */
type PadOf = Omit<ComponentProps<typeof RemotePad>, "source" | "isDisabled">;

/**
 * The phone's player, one fixed layout with a mouse or a finger (R42): what the page draws above
 * (above: a remote's picture of the screen's place; the local player's picture is the page's own,
 * just before it), then the controls' one grey panel at the page's foot (P12, phone-player.css):
 * what stands at its top (top: the note of what was skipped, P21), the timeline, the pad (R43,
 * RemotePad) and the buttons' row on the pad's columns (PadMenus, P13); then what the page draws
 * after it (children). While a screen is asked to take the film, the
 * hand-over's card is in the pad's place, the picture playing on above it (R44). One layout for the local player held upright or as
 * narrow as a phone (PageControls) and the sender's remote (play-castee.tsx): only target, the pad's,
 * tells them apart. isDisabled has the timeline and the pad take no press; rootRef is its root,
 * the player's own controls (data-player-controls), and a focus container where isFocusContainer.
 */
export function PhonePlayer(props: {
  readonly className: string;
  readonly rootRef: RefObject<HTMLDivElement | null>;
  readonly isFocusContainer: boolean;
  readonly above?: ReactNode;
  /** What stands at the panel's top, above the timeline, moving no button as it comes (P21). */
  readonly top?: ReactNode;
  readonly target: PlayerSource;
  readonly isDisabled: boolean;
  /** Whether the timeline's arrows seek as the player's do (PadTimeline). */
  readonly hasArrowsAsCommands: boolean;
  readonly pad: PadOf;
  readonly chips: ReactNode;
  /** The stage ⤢ puts full screen; none on a remote, casting never full screen. */
  readonly fullScreenOf?: RefObject<HTMLElement | null> | undefined;
  /** What a remote has in ⤢'s place (PadMenus'): the castee page's end of the cast (D803). */
  readonly inFullScreensPlace?: ReactNode;
  readonly children?: ReactNode;
}): JSX.Element {
  const { rootRef, className, isFocusContainer, above, top, target, isDisabled } = props;
  const { hasArrowsAsCommands, pad, chips, fullScreenOf, children } = props;
  return (
    <div
      ref={rootRef}
      className={`phone-player ${className}`}
      data-player-controls=""
      {...(isFocusContainer ? { "data-focus-container": "" } : {})}
    >
      {above}
      <div className="phone-player__panel">
        <div className="phone-player__top">{top}</div>
        <PadTimeline
          source={target}
          isDisabled={isDisabled}
          hasArrowsAsCommands={hasArrowsAsCommands}
        />
        <PlayerHandOver
          shows="waiting"
          otherwise={<RemotePad source={target} isDisabled={isDisabled} {...pad} />}
        />
        <PadMenus
          menus={chips}
          fullScreenOf={fullScreenOf}
          inFullScreensPlace={props.inFullScreensPlace}
        />
      </div>
      {children}
    </div>
  );
}

/**
 * What lies over the picture of a device held upright out of full screen, the overlay's counterpart
 * there (OverlayOver): the talking face, top left (R57), and the offers (P21, R56): Up next, Skip
 * and Still watching at the picture's bottom-right, 12 px in, their card's words without its still
 * (phone-player.css), where they move none of the controls under it (the player's PageControls, the remote's CasteePlaying). A press on one
 * is the offer's alone: the film takes a mouse's clicks on its video only (usePressesOnTheFilm).
 * Without the face here, no phone held upright ever showed it (the owner, 2026-12-23).
 */
export function UprightOverThePicture(props: {
  readonly film: FilmParts;
  readonly offer: OfferPiece | undefined;
}): JSX.Element {
  const areaRef = useRef<HTMLDivElement>(null);
  const [hasOffer, setHasOffer] = useState(false);
  return (
    <>
      <TalkingFace />
      <div className="phone-player__offers">
        <ConvenienceArea
          film={props.film}
          offer={props.offer}
          hasOffer={hasOffer}
          isOverlayFull
          onOffered={setHasOffer}
          areaRef={areaRef}
        />
      </div>
    </>
  );
}
