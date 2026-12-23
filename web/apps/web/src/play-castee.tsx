// SPDX-License-Identifier: MPL-2.0

import { PlayUpwardContext } from "./play-upward.ts";
import "./cast.css";
import "./play-castee.css";
import "./cast-words.ts";

import type { CastSending } from "@orpheum/sdk/live-connection";
import { use, useMemo, type ComponentProps, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { browserStorage, tabStorage } from "./browser-storage.ts";
import { useReceiverHeard } from "./cast-remote-heard.ts";
import type { Cast } from "./cast.ts";
import { filmOn, useHostedPanel, useRemoteTitle, type CastOn } from "./castee-film.tsx";
import {
  isServerLostIn,
  useEpisodesMovedTo,
  useHeldCast,
  usePlaysHere,
} from "./castee-session.tsx";
import { useRemoteMoves } from "./cast-remote-moves.ts";
import {
  useCastSession,
  useSwapsBackAtTheEnd,
  useTellsWhyItsReceiverEndedIt,
  useWhereItStood,
  type PlaysHereFrom,
} from "./castee-cast-end.ts";
import {
  useAddressFollowsTheCast,
  useAroundTold,
  useLeavesAtTheCastsEnd,
} from "./castee-moves-followed.ts";
import {
  CasteeContexts,
  CasteeOffer,
  CasteeOfferContext,
  CasteePanel,
  CasteeStage,
  CasteeWindow,
  notHere,
  useCasteeCommands,
  useCasteePad,
} from "./cast-page.tsx";
import { CasteeCentre } from "./castee-start.tsx";
import { useFilmInTheBar } from "./play-way-back.ts";
import { useHoldsRemote } from "./session-store.ts";
import { useCasteeStart } from "./castee-starting.ts";
import {
  holdsNoFilmIn,
  useCasteeTarget,
  type CasteeTarget,
  type WorkedSession,
} from "./castee-target.ts";
import type { RemoteOffers } from "./cast-remote-offer.tsx";
import { useLeavesFullScreen } from "./film-fullscreen.ts";
import { useShowsARemote } from "./hidden-need.ts";
import { VolumeShown } from "./over-the-picture.tsx";
import { OverlayBack } from "./play-up.tsx";
import { parentOf } from "./upward.ts";
import { useLeavesForThePageAbove } from "./up-next.tsx";
import { UprightOverThePicture } from "./phone-player.tsx";
import { useHasControlsOverThePicture } from "./upright.ts";
import { useMembership } from "./together-membership.ts";
import { TogetherBehindTheRemote } from "./together-on-the-remote.tsx";
import type { AroundFile } from "./around-file.ts";
import type { Resource } from "./use-resource.ts";
import { useShowsACasteesVolume, useVolumeShown } from "./volume-shown.ts";

/**
 * The Play page while its device casts the cast castId (D555 §8, the rework plan's phase 4 item 3):
 * the same page with the other target, the castee (useCasteeTarget), laid out as the remote was
 * (D548; the owner, 2026-11-26), upright, on its side and on a computer alike, full screen or not
 * (CasteePlaying): the castee's picture of its place where the video would be, with Up next and the skips over
 * it; under it, or beside it on its side, the timeline, the 3×3 pad and the menus' row. Every end of
 * the cast swaps the target back to the video here at the castee's last place, paused alone (as the
 * castee had it, where this tab stopped the cast: D564 §1), playing on in a Watch Together session,
 * with no note and no press asked (D555 §5; useSwapsBackAtTheEnd). The cast moved into a Watch
 * Together part is no end (useCastSession). The castee not heard, the reconnecting sign shows on its
 * picture and nothing takes a press (D555 §6); the server alone ends the cast. The page fills the
 * window under the top bar, scrolling where it does not fit (play-castee.css).
 */
export function CasteePlay(props: {
  readonly castId: number;
  /** The film of the Play page. */
  readonly fileId: number;
  readonly onPlayHere: PlaysHereFrom;
}): JSX.Element | null {
  // Its page hidden, it keeps connecting as when shown, so the castee's controls stay at hand (D482 §3).
  useShowsARemote();
  const { castId } = props;
  // Its end waits for this page's word on where the film goes (the session store's output).
  useHoldsRemote(castId);
  const sent = useHeldCast(castId);
  if (sent === undefined) {
    return null;
  }
  return (
    <section className="castee-play" aria-labelledby="castee-play-sign">
      <CasteePlayOf sent={sent} pageFileId={props.fileId} onPlayHere={props.onPlayHere} />
    </section>
  );
}

/**
 * The page over the cast sent while it lasts; as it ends, nothing, the film played here again or the
 * page gone home where nothing was on (usePlaysHere). The film ended on the castee with nothing next,
 * the page goes above it, the cast going on (useLeavesAtTheCastsEnd); the cast moved on to
 * another episode, the page's address follows it (useAddressFollowsTheCast).
 */
function CasteePlayOf(props: {
  readonly sent: CastSending;
  readonly pageFileId: number;
  readonly onPlayHere: PlaysHereFrom;
}): JSX.Element | null {
  const { pageFileId } = props;
  // Casting is never full screen (the owner, 2026-11-26: "Never offer the fullscreen mode button when
  // casting"): a cast started from the film full screen leaves it, as Ready on always did (D440 §5).
  useLeavesFullScreen();
  const { connection, snapshot, over, casts } = useCastSession(props.sent.castId);
  const episodes = useEpisodesMovedTo();
  const sent = filmOn(props.sent, snapshot, episodes.of);
  const hosted = useHostedPanel();
  const worked = hosted?.snapshot ?? snapshot;
  const stoodRef = useWhereItStood(worked);
  const playHere = usePlaysHere(sent, pageFileId, props.onPlayHere);
  useTellsWhyItsReceiverEndedIt(sent.castId, over, sent.receiverName);
  useSwapsBackAtTheEnd(sent.castId, over, {
    stoodRef,
    isInASession: useIsInASession(),
    playHere,
    fileId: sent.fileId,
    isFilmless: holdsNoFilmIn(worked),
  });
  useLeavesAtTheCastsEnd(
    { fileId: sent.fileId, pageFileId, episodeOf: episodes.of },
    useLeavesForThePageAbove(),
  );
  useAddressFollowsTheCast(sent.fileId, pageFileId, episodes.of);
  if (over !== undefined) {
    return null;
  }
  return (
    <>
      {sent.fileId === 0 ? (
        <div className="castee-play__page">
          <CasteeTop sign="cast.readyOn" receiverName={sent.receiverName} />
        </div>
      ) : (
        <CasteePlaying
          sent={sent}
          cast={{ snapshot, connection }}
          casts={casts}
          hosted={hosted}
          onAround={episodes.note}
        />
      )}
      <TogetherBehindTheRemote />
    </>
  );
}

/** Whether this tab takes part in a Watch Together session, as its host or a signed-in guest. */
function useIsInASession(): boolean {
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  const isViewing = useMembership(browserStorage, "viewer") !== undefined;
  return isHosting || isViewing;
}

/**
 * The cast's title (useRemoteTitle), put in the bar as this device's film, each episode as the cast
 * moves on, as the player puts its own (D787 §1); not a signed-in guest's, whose bar has the host's
 * (D787 §6); with it the bar's way back, as where the film plays here (useFilmInTheBar).
 */
function useCastTitlePlayed(
  casts: Resource<readonly Cast[]>,
  sent: CastOn,
): ReturnType<typeof useRemoteTitle> {
  const title = useRemoteTitle(casts, sent);
  const isAGuest = useMembership(browserStorage, "viewer") !== undefined;
  useFilmInTheBar({ fileId: sent.fileId, itemId: title.itemId }, title.upward, {
    isPlayedHere: !isAGuest,
  });
  return title;
}

/**
 * The page while a film plays on the castee, the Play page's player with the castee its target (D555
 * §8, P20): the castee's scrub-bar picture of its place (RemotePicture) where the video would be,
 * with Up next or a skip where the player's offers go (CasteeOffer, P21), and in its centre the
 * reconnecting sign while the castee is not heard, the castee's wait for a press on its own remote
 * while it holds the cast for one (D564 §2), else the volume a moment after it was set. Held upright,
 * the phone's panel under it, its pad's target the castee (CasteePanel, R42, P12); else the player's
 * own overlay over it, shown throughout (TargetOverlay). Casting is never full screen (the owner,
 * 2026-11-26: "Never offer the fullscreen mode button when casting"): in full screen's place, upright
 * and not, the end of the cast, asked first (EndCastButton, D803). The castee is the target (D555
 * §8); its session the one it is commanded in, the hosted session's while this tab hosts Watch
 * Together (D364 §11), its sound and choices the cast's. While the castee is not heard, nothing takes
 * a press (D555 §6); through the cast's start, from the choice of the TV until its first picture,
 * only Cancel and the pad's volume do (D569 §2, castee-start.tsx).
 */
function CasteePlaying(props: {
  readonly sent: CastOn;
  readonly cast: WorkedSession;
  readonly casts: Resource<readonly Cast[]>;
  readonly hosted: WorkedSession | undefined;
  readonly onAround: (around: AroundFile) => void;
}): JSX.Element {
  const { sent, hosted, onAround } = props;
  const isHeard = useReceiverHeard(sent, props.cast.snapshot);
  const target = useCasteeTarget({ worked: hosted ?? props.cast, cast: props.cast, sent, isHeard });
  const around = useAroundTold(sent.fileId, onAround);
  const moves = useRemoteMoves(sent, around);
  const title = useCastTitlePlayed(props.casts, sent);
  const start = useCasteeStart(target, isHeard, props.cast.snapshot); // D569 §2
  // The keys wait through the start as its buttons do (D569 §2): a TV loading may already say a place.
  const waited = start.isDisabled ? { ...target, isReady: false } : target;
  const stageRef = useCasteeCommands(waited);
  const volume = useVolumeShown();
  useShowsACasteesVolume(target.sound, volume.show);
  const pad = useCasteePad(target, moves, volume.show);
  const isOver = useHasControlsOverThePicture();
  const offered = useOffered(sent, target, around?.upNext);
  const stage = {
    stageRef,
    fileId: sent.fileId,
    target,
    art: title.art,
    centre: (
      <CasteeCentre sent={sent} shown={start} isServerLost={isServerLostIn([props.cast, hosted])}>
        <VolumeShown sound={target.sound} isShown={volume.isShown} />
      </CasteeCentre>
    ),
  };
  return (
    <CasteeContexts fileId={sent.fileId} upward={title.upward}>
      <CasteeOfferContext value={offered}>
        <CasteeSaid receiverName={sent.receiverName} />
        {isOver ? (
          <CasteeWindow stage={stage} target={waited} moves={moves} start={start} ending={sent} />
        ) : (
          <CasteePanel
            stage={
              <CasteeStage
                {...stage}
                over={<UprightOverThePicture film={notHere} offer={CasteeOffer} />}
              />
            }
            stageRef={stageRef}
            target={target}
            isDisabled={start.isDisabled}
            pad={{ ...pad, ...start.pad }}
            ending={sent}
          />
        )}
      </CasteeOfferContext>
    </CasteeContexts>
  );
}

/** What the castee's offer reads (CasteeOfferContext): the cast, its target and the episode after it. */
function useOffered(
  sent: CastOn,
  source: CasteeTarget,
  upNext: ComponentProps<typeof RemoteOffers>["upNext"],
): ComponentProps<typeof RemoteOffers> {
  return useMemo(() => ({ sent, source, upNext }), [sent, source, upNext]);
}

/**
 * While a film plays on the TV, nothing above its picture (P15): the bar has the way back and the
 * film's name, the pill the screen's. The page keeps its heading, the name of what plays (P4), and
 * the section its name, "On: ‹TV›", for a screen reader alone.
 */
function CasteeSaid(props: { readonly receiverName: string }): JSX.Element {
  const { t } = useTranslation();
  const upward = use(PlayUpwardContext);
  const parent = upward === undefined ? undefined : parentOf(upward);
  return (
    <>
      {parent === undefined ? null : <h1 className="castee-play__said">{parent.label}</h1>}
      <h2 id="castee-play-sign" className="castee-play__said">
        {t("cast.on", { name: props.receiverName })}
      </h2>
    </>
  );
}

/**
 * The castee page's bar before a film plays there, the bar of what plays showing none: the way up,
 * and under it its sign, "Ready on ‹TV›".
 */
function CasteeTop(props: {
  readonly sign: "cast.readyOn";
  readonly receiverName: string;
}): JSX.Element {
  const { t } = useTranslation();
  return (
    <div className="castee-play__top" data-focus-container="">
      <div className="castee-play__heading">
        <OverlayBack />
      </div>
      <div className="castee-play__where">
        <h2 id="castee-play-sign" className="castee-play__sign">
          {t(props.sign, { name: props.receiverName })}
        </h2>
      </div>
    </div>
  );
}
