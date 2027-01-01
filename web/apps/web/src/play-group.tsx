// SPDX-License-Identifier: MPL-2.0

import { SessionVoiceContext } from "./session-voice.ts";
import "./play.css";
import "./together-viewer.css";
import "./cast-words.ts";

import type { Standing, TogetherEndReason } from "@orpheum/sdk/together";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useCallback, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { AirPlayGrantsContext, sessionAirPlayGrants } from "./airplay.ts";
import { EmptyStage } from "./film-stage.tsx";
import { Cluster } from "./layout.tsx";
import { NowPlayingPill } from "./now-playing-chips.tsx";
import { GroupFilm } from "./play-group-film.tsx";
import { useLinkGuest, useLinkGuestsCast } from "./play-guest.ts";
import { useNotesTheGroupsFilmShown } from "./playing-here.ts";
import { OverlayBack } from "./play-up.tsx";
import { guestsUpward, PlayUpwardContext } from "./play-upward.ts";
import { resumes } from "./router.ts";
import { useServices, useToken } from "./services.ts";
import { SoundOnPill } from "./sound-on-pill.tsx";
import { useToldNoFilmHereWhileCasting } from "./together-film-session.ts";
import { useFollowsTheGroupsFilm, useOverWhenEnded } from "./together-group-plays.ts";
import { GuestTopBar } from "./together-guest-controls.tsx";
import { GuestsWayOut } from "./together-guest-held.tsx";
import { TogetherDebug } from "./together-debug.tsx";
import { CastingStage, useCastingTheGroupsFilm } from "./together-on-the-remote.tsx";
import { NewsOfOthers } from "./together-over-the-film.tsx";
import { useSessionEnd } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";
import { hasBeenPressed, useKeptVideo, type KeptVideo } from "./together-tap.ts";
import { SessionOver } from "./together-viewer-outside.tsx";
import { TapToContinue } from "./together-viewer-tap.tsx";
import { GuestSessionHolder, TalkOverTheFilm } from "./together-voice.tsx";
import { useGuestSession, useHasGuestSessionHolder } from "./together-voice-hold.ts";
import { useTogether, useToldStanding } from "./use-together.ts";

// The Play page of a Watch Together group's film for a guest (D384 §2; D740's slice 8): their
// session around it, and the stage the film plays on (play-group-film.tsx).

/**
 * The group's film on its Play page, for a guest in a session that plays it (D384 §2): the one page
 * every film plays on, here as a guest's, the film following the group, with who is here, voice,
 * their own volume and Leave; it moves to the Play page of the next film the group plays, as it does
 * from the guest's own page (/together). As the group's film stops, a guest by link goes back to
 * their page (/together) to wait (the owner, 2026-11-17); a signed-in guest waits where they are, the
 * stage saying so (D774 §2). A guest by link's is the bare page (D372 §10), casting
 * as the membership (D518), its end and tap the page's around it (useLinkGuest); a signed-in
 * guest's is MembersFilmPage.
 */
export function GroupFilmPage(props: { readonly membership: Membership }): JSX.Element {
  const { navigation } = useServices();
  const linkGuest = useLinkGuest();
  useNotesTheGroupsFilmShown(); // a cast from over it follows the group (D371 §4)
  const isByLink = linkGuest !== undefined;
  const toFilm = useCallback(
    (fileId: number) => {
      const shown = navigation.route();
      if (fileId === 0) {
        if (isByLink && shown.screen === "play") {
          navigation.replace({ screen: "together" });
        }
        return;
      }
      if (shown.screen === "together" || (shown.screen === "play" && shown.fileId !== fileId)) {
        navigation.replace({ screen: "play", fileId, start: resumes });
      }
    },
    [navigation, isByLink],
  );
  if (linkGuest === undefined) {
    return <MembersFilmPage membership={props.membership} toFilm={toFilm} />;
  }
  return (
    <ViewerSession
      membership={props.membership}
      hasJoinedHere={linkGuest.hasJoinedHere}
      kept={linkGuest.kept}
      onOver={linkGuest.onOver}
      onGroupFilm={toFilm}
    />
  );
}

/**
 * The group's film on its Play page for a signed-in guest (GroupFilmPage). Ended, they are taken home
 * and told why (useSessionEnd); sent away for the host's connection, the page says so, with Join
 * again. A page shown by a press needs no tap to continue: the press was it. The session's connection
 * and voice are held above the page (GuestSessionHolder, in the app's SessionVoiceProvider), so the
 * next film's page goes on with them; a page with no holder above it holds its own.
 */
function MembersFilmPage(props: {
  readonly membership: Membership;
  readonly toFilm: (fileId: number) => void;
}): JSX.Element {
  const { endReason, endWords, over } = useSessionEnd(true, undefined);
  const keptVideo = useKeptVideo(hasBeenPressed());
  const hasHolder = useHasGuestSessionHolder();
  if (endReason !== undefined) {
    return <SessionOver reason={endReason} words={endWords} onAgain={over.again} />;
  }
  const session = (
    <ViewerSession
      membership={props.membership}
      hasJoinedHere={false}
      kept={keptVideo}
      onOver={over.end}
      onGroupFilm={props.toFilm}
    />
  );
  return hasHolder ? session : <GuestSessionHolder>{session}</GuestSessionHolder>;
}

/** What a viewer's page waits on before its film can play: its tap. */
function standingOf(kept: KeptVideo): Standing {
  return kept.hasHadATap ? "" : "needsTap";
}

/**
 * A viewer in the session: the playback, with nothing asked of how they hear it (D336 §4), and named
 * events. Who is here, the voice, the volumes, Leave and Cast are the bar's session sheet's, a guest
 * by link's as a signed-in guest's (D752 §4; ui-duplicates-audit-2026-12-23.md). Until the player is
 * ready it holds no one up (D246 §6). The session, its connection and the voice, is the
 * GuestSessionHolder's above it: nothing shows until that holds it.
 */
function ViewerSession(props: {
  readonly membership: Membership;
  /** Whether this page joined by the link itself, rather than came back to the membership. */
  readonly hasJoinedHere: boolean;
  readonly kept: KeptVideo;
  readonly onOver: (reason: TogetherEndReason) => void;
  /** Told each film the group plays, on a page that follows it to that film's Play page. */
  readonly onGroupFilm?: ((fileId: number) => void) | undefined;
}): JSX.Element | null {
  const { onOver, kept, membership } = props;
  const session = useGuestSession(membership, kept.hasHadATap);
  const connection = session?.connection;
  const snapshot = session?.snapshot;
  const isConnected = snapshot?.status === "connected";
  useOverWhenEnded(snapshot, onOver, "unsaid");
  useFollowsTheGroupsFilm(snapshot, props.onGroupFilm);
  useToldStanding(isConnected ? connection : undefined, standingOf(kept));
  if (session === undefined) {
    return null;
  }
  const { voice } = session;
  if (!kept.hasHadATap) {
    // As a page of its own: nothing of the session plays or shows under it (the owner, 2026-10-13).
    return (
      <TapToContinue
        roster={snapshot?.roster ?? []}
        connection={isConnected ? connection : undefined}
        hasJoinedHere={props.hasJoinedHere}
      />
    );
  }
  // The player's overlay reaches the people's volumes and Talk from it (D440 §2, §3).
  return (
    <SessionVoiceContext value={voice}>
      <GuestTopBar />
      <ViewingArea
        {...{ kept, connection, snapshot }}
        isVoiceWaiting={voice.tap.isWaiting}
        credential={membership.credential}
        isPlayPage
      />
      <NewsOfOthers snapshot={snapshot} video={kept.video} />
      <TogetherDebug snapshot={snapshot} />
      {/* Every guest works the session from the pill, its sheet (D752 §4), over the film or above
          the waiting stage (D913 §2): nothing of it stands on the page beside the film (R57; the
          owner, 2026-12-21). */}
    </SessionVoiceContext>
  );
}

/**
 * The group's film followed on a cast's receiver that takes a guest's part in their session (D371 §4):
 * just another follower, by the guest's credential the cast handed it, as the guest's own device
 * followed it, black while nothing plays. Its page's press, Use, gave it its sound.
 */
export function FollowsTheGroupHere(props: { readonly credential: string }): JSX.Element {
  const token = useToken();
  const { connection, snapshot } = useTogether({
    credential: props.credential,
    sessionToken: token,
    role: "video", // it plays the group's film here
  });
  const kept = useKeptVideo();
  return (
    <ViewingArea
      kept={kept}
      isVoiceWaiting={false}
      credential={props.credential}
      connection={connection}
      snapshot={snapshot}
      isOnAReceiver
    />
  );
}

/**
 * Where the film plays: black while nothing does (NothingPlays), else the group's film, followed, in
 * the session's kept video; over it, a tap while the voices wait for one, as a phone call did (the
 * owner, 2026-10-13: "a small 'tap to re-enable sound' over the video"). While this device casts, its
 * receiver plays the film in its place, and this one holds the group's controls its rights give (D371
 * §4), telling its session it plays no film, so it never leads in its receiver's place (D374 §1).
 */
function ViewingArea(props: {
  readonly kept: KeptVideo;
  readonly isVoiceWaiting: boolean;
  readonly credential: string;
  readonly connection: ReturnType<typeof useTogether>["connection"];
  readonly snapshot: TogetherSnapshot | undefined;
  /** Whether a cast's receiver follows the group here, taking the guest's part (FollowsTheGroupHere). */
  readonly isOnAReceiver?: boolean;
  /**
   * Whether it is the guest's Play page, framed as the own Play page is (play.tsx's PlayArea, .play),
   * not a receiver's ready page, which keeps its own.
   */
  readonly isPlayPage?: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const fileId = props.snapshot?.group?.fileId ?? 0;
  const { connection } = props;
  // A guest by link, signed in to nothing, casts as the membership, from the sheet (LinkGuestsCast).
  const guestCast = useLinkGuestsCast();
  const airPlayGrants = guestCast?.airPlayGrants;
  const { isCasting, stage } = useCastingTheGroupsFilm(props.snapshot, guestCast);
  useToldNoFilmHereWhileCasting(connection, isCasting);
  if (stage !== undefined) {
    return <CastingStage snapshot={props.snapshot} connection={connection} {...stage} />;
  }
  return (
    <section aria-label={t("together.stage")} {...stageFrameOf(props.isPlayPage === true)}>
      {fileId === 0 || connection === undefined ? (
        <NothingPlays
          snapshot={props.snapshot}
          isVoiceWaiting={props.isVoiceWaiting}
          isPlayPage={props.isPlayPage === true}
        />
      ) : (
        // A guest by link AirPlays by their membership's grants, whatever their controls (D519 §1).
        <AirPlayGrantsContext value={airPlayGrants ?? sessionAirPlayGrants}>
          <GroupFilm
            key={fileId}
            keptVideo={props.kept.video}
            isVoiceWaiting={props.isVoiceWaiting}
            fileId={fileId}
            credential={props.credential}
            following={{ connection }}
            isOnAReceiver={props.isOnAReceiver}
          />
        </AirPlayGrantsContext>
      )}
    </section>
  );
}

/**
 * The stage's frame: on the guest's Play page the own Play page's (play.tsx's PlayArea), whose
 * remote's first arrow starts on the video (focus-navigation.ts); a receiver's, its own.
 */
function stageFrameOf(isPlayPage: boolean): Record<string, string> {
  return isPlayPage
    ? { className: "play", "data-focus-container": "", "data-focus-start": "" }
    : { className: "together-viewer__viewing" };
}

/**
 * The stage while no film plays here: black (D246 §6), saying, once the session says it plays
 * nothing, that it waits for the host to start a film (the owner, 2026-10-30: a guest who joined
 * "won't know what to do"), with the voices' tap asked for over it while they wait for one. On the
 * guest's Play page, above it, their way out, the pill and Talk, no bar being drawn there (D913 §2).
 */
function NothingPlays(props: {
  readonly snapshot: TogetherSnapshot | undefined;
  readonly isVoiceWaiting: boolean;
  readonly isPlayPage: boolean;
}): JSX.Element {
  const { t } = useTranslation();
  const { snapshot } = props;
  const isWaiting = snapshot?.status === "connected" && (snapshot.group?.fileId ?? 0) === 0;
  return (
    <>
      {props.isPlayPage ? <GuestsWaitingTop /> : null}
      {isWaiting ? <p>{t("together.waitsForAFilm")}</p> : null}
      <EmptyStage>
        {props.isVoiceWaiting ? (
          // Its tap is the page's (playWaitingAtTaps): the Pill only asks for one.
          <SoundOnPill isForVoices onPress={() => undefined} />
        ) : null}
      </EmptyStage>
    </>
  );
}

/**
 * The guest's way out, the pill and Talk while no film plays, as the player's overlay carries them
 * while one does (D913 §2): the bar that held them is drawn on no Play page.
 */
function GuestsWaitingTop(): JSX.Element {
  return (
    <PlayUpwardContext value={guestsUpward}>
      <GuestsWayOut>
        <div className="together-viewer__waiting-top">
          <Cluster space="2">
            <OverlayBack />
            <NowPlayingPill isCompact />
            <TalkOverTheFilm />
          </Cluster>
        </div>
      </GuestsWayOut>
    </PlayUpwardContext>
  );
}
