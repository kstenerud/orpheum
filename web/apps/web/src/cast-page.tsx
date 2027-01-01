// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./play-castee.css";

import {
  createContext,
  use,
  useRef,
  type ComponentProps,
  type Context,
  type ContextType,
  type JSX,
  type ReactNode,
  type RefObject,
} from "react";

/**
 * The cast page's parts (D797 §1): one page for every cast, drawn alike for a cast its person makes
 * (play-castee.tsx) and for a Watch Together guest's cast of the group's film (guest-cast-page.tsx).
 * The castee's picture where the video would be (CasteeStage), under it upright the phone's panel of
 * the timeline, the pad and the menus (CasteePanel), else the player's own overlay over it
 * (CasteeWindow), each with the castee the target.
 */

import { EndCastButton } from "./cast-end-button.tsx";
import { RemoteOffers, RemotePicture } from "./cast-remote-offer.tsx";
import { RemoteButtons } from "./castee-session.tsx";
import type { CasteeStart } from "./castee-starting.ts";
import type { CasteeTarget } from "./castee-target.ts";
import type { FilmParts } from "./film-parts.ts";
import { PanelsWayBack, PhonePlayer, UprightOverThePicture } from "./phone-player.tsx";
import { PlayItemContext, PlayUpwardContext } from "./play-upward.ts";
import type { PlaybackTarget } from "./playback-target.ts";
import type { SequenceMoves } from "./player-control.ts";
import { usePlayersControls } from "./player-commands.ts";
import { TargetOverlay } from "./player-overlay.tsx";
import { ScrubPicturesContext } from "./scrub-pictures.tsx";
import { useScrubPictures } from "./scrub-pictures-read.ts";
import { TargetMenus } from "./target-menus.tsx";
import { noVideo } from "./cast-page-hooks.ts";

/**
 * Off a phone held upright, the castee's stage in the window with the player's own overlay over it
 * (TargetOverlay, P20), its target the castee as it waits through the start (waited), its menus
 * taking no press until the start is done, its ▶ the start's (D569 §2, §3), in full screen's place
 * what the page gives there (the end of the cast, D803).
 */
export function CasteeWindow(props: {
  readonly stage: Omit<ComponentProps<typeof CasteeStage>, "over">;
  readonly target: CasteeTarget;
  readonly moves: SequenceMoves;
  /** The cast's start, through which the menus take no press (D569 §2), and the pad's ▶. */
  readonly start: Pick<CasteeStart, "isDisabled"> & {
    readonly pad: Pick<CasteeStart["pad"], "playRef">;
  };
  /**
   * The cast its end ends, in full screen's place (D803); undefined, nothing there. Always given,
   * so no caller leaves it out unsaid (ui-duplicates-audit-2026-12-23).
   */
  readonly ending: CastEnded | undefined;
}): JSX.Element {
  const { stage, start } = props;
  return (
    <div className="castee-play__window">
      <CasteeStage
        {...stage}
        over={
          <TargetOverlay
            target={props.target}
            pictureRef={stage.stageRef}
            offer={CasteeOffer}
            moves={props.moves}
            playRef={start.pad.playRef}
            menusAround={(menus) => (
              <RemoteButtons isDisabled={start.isDisabled}>{menus}</RemoteButtons>
            )}
            inFullScreensPlace={endOf(props.ending)}
          />
        }
      />
    </div>
  );
}

/**
 * Held upright, the phone's player over the castee (PhonePlayer, R42, P12): its stage, the talking
 * face and the offers over its picture (UprightOverThePicture, R57, P21), then the panel, at its top
 * the way up and the pill, no bar being drawn on a Play page (PanelsWayBack, D913 §2), the
 * timeline, the pad and the menus, in ⤢'s place what the page gives there (the end of the cast,
 * D803). It draws what lies over the picture itself, so no cast page leaves it out
 * (ui-duplicates-audit-2026-12-23). It is the player's own controls for the castee's stage
 * (usePlayersControls), so Space and M are the player's on it.
 */
export function CasteePanel(props: {
  readonly stage: Omit<ComponentProps<typeof CasteeStage>, "over">;
  readonly target: CasteeTarget;
  readonly isDisabled: boolean;
  readonly pad: ComponentProps<typeof PhonePlayer>["pad"];
  /**
   * The cast its end ends, in ⤢'s place (D803); undefined, nothing there. Always given, so no
   * caller leaves it out unsaid.
   */
  readonly ending: CastEnded | undefined;
}): JSX.Element {
  const { target, isDisabled, stage } = props;
  const pageRef = useRef<HTMLDivElement>(null);
  usePlayersControls(pageRef, stage.stageRef);
  return (
    <PhonePlayer
      className="castee-play__page"
      rootRef={pageRef}
      isFocusContainer={false}
      above={
        <CasteeStage
          {...stage}
          over={<UprightOverThePicture film={notHere} offer={CasteeOffer} />}
        />
      }
      top={<PanelsWayBack />}
      target={target}
      isDisabled={isDisabled}
      hasArrowsAsCommands={false}
      pad={props.pad}
      inFullScreensPlace={endOf(props.ending)?.()}
      chips={
        <RemoteButtons isDisabled={isDisabled}>
          <TargetMenus target={target} />
        </RemoteButtons>
      }
    />
  );
}

/** The cast the castee page's end ends (EndCastButton): its id, and the device it plays on. */
export type CastEnded = Pick<ComponentProps<typeof EndCastButton>, "castId" | "receiverName">;

/**
 * The end of the cast where full screen stands in a film played here, casting never full screen
 * (D803), told as its question opens and closes (onAskingChange), so an overlay that draws it stays
 * shown; none where the page gives no cast to end.
 */
function endOf(
  cast: CastEnded | undefined,
): ((onAskingChange?: (isAsking: boolean) => void) => JSX.Element) | undefined {
  return cast === undefined
    ? undefined
    : (onAskingChange) => (
        <EndCastButton
          castId={cast.castId}
          receiverName={cast.receiverName}
          onAskingChange={onAskingChange}
        />
      );
}

/** The castee's film, as an offer over it reads it: no video here, no link measured. */
const notHere: FilmParts = {
  videoRef: noVideo,
  readLinkKbps: () => undefined,
  failure: undefined,
};

/** What the castee's offer reads (CasteeOffer): the cast, its target and the episode after it. */
export const CasteeOfferContext: Context<ComponentProps<typeof RemoteOffers> | undefined> =
  createContext<ComponentProps<typeof RemoteOffers> | undefined>(undefined);

/**
 * The castee's offer where the player's goes (P21), in the overlay's convenience area or over the
 * upright picture's corner: Up next or a skip (RemoteOffers).
 */
function CasteeOffer(): JSX.Element | null {
  const told = use(CasteeOfferContext);
  return told === undefined ? null : <RemoteOffers {...told} />;
}

/**
 * The page's way up, the title it casts, whose poster and lines the way back shows as the Play
 * page's does (P9; OverlayBack, PanelsWayBack), and the film's scrub-bar pictures
 * (scrub-pictures.tsx), read once for the page: the stage's picture and the timeline's (D571 §1),
 * loaded at once, as the film plays on the television, not here. Before, the title went untold, and
 * the way back was the bare ‹ and the name of the page above (the owner, 2027-01-01).
 */
export function CasteeContexts(props: {
  readonly fileId: number;
  /** The title cast, undefined while unknown. */
  readonly itemId: number | undefined;
  readonly upward: ContextType<typeof PlayUpwardContext>;
  readonly children: ReactNode;
}): JSX.Element {
  const pictures = useScrubPictures(props.fileId, "elsewhere");
  return (
    <PlayUpwardContext value={props.upward}>
      <PlayItemContext value={props.itemId}>
        <ScrubPicturesContext value={pictures}>{props.children}</ScrubPicturesContext>
      </PlayItemContext>
    </PlayUpwardContext>
  );
}

/**
 * The offer area (D548 §2): where the video would be, the castee's scrub-bar picture where it says
 * it stands (RemotePicture), 16:9 and as large as its cell lets it, what is drawn over it (over: the
 * overlay, or the offers over an upright picture) and its centre's one sign (centre).
 */
export function CasteeStage(props: {
  /** The stage itself, the castee's picture to the player's keys and commands (PlayerStage). */
  readonly stageRef: RefObject<HTMLDivElement | null>;
  /** The film the castee plays, whose scrub-bar pictures the stage draws. */
  readonly fileId: number;
  readonly target: PlaybackTarget;
  readonly art: Parameters<typeof RemotePicture>[0]["art"];
  readonly over: ReactNode;
  readonly centre: ReactNode;
}): JSX.Element {
  const { fileId, target, stageRef, art } = props;
  return (
    <div className="castee-play__offer-cell">
      <div ref={stageRef} className="castee-play__stage">
        <div className="castee-play__picture" aria-hidden="true">
          <RemotePicture fileId={fileId} positionMs={target.reportedPositionMs} art={art} />
        </div>
        {props.over}
        {props.centre}
      </div>
    </div>
  );
}
