// SPDX-License-Identifier: MPL-2.0

import type { CannotKeepUp, PlaybackReport, TogetherEndReason } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import { soundOnAtTap } from "@orpheum/sdk/together-sound";
import { useCallback, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { tabStorage } from "./browser-storage.ts";
import { useToken } from "./services.ts";
import { TogetherNews } from "./together-news.tsx";
import { useMembership } from "./together-membership.ts";
import { SoundOnPill } from "./sound-on-pill.tsx";
import { useMutedByTheBrowser } from "./played-muted.ts";
import { useOverWhenEnded } from "./together-group-plays.ts";
import { useGoesToAFilmPutOnForTheGroup, useLeadingPlayer } from "./together-leading.ts";
import { useHostsSessionOver, usePausesAsTheSessionMovesAway } from "./together-session-end.ts";
import type { Membership } from "./together-storage.ts";
import { NewsOfOthers, OnTheFilmsStage, TogetherPanel } from "./together-over-the-film.tsx";
import { OnlyOnThePanelsPage } from "./together-panel-place.tsx";
import { HostVoiceControls } from "./together-voice.tsx";
import { useTogether, useToldCannotKeepUp } from "./use-together.ts";

/** What the host's player is given: the film, its video, and where it starts. */
interface HostPlayer {
  readonly fileId: number;
  /**
   * The video playing the film now, null while there is none: another when the player moves to a
   * lower quality, which the session follows without stopping the film for everyone.
   */
  readonly video: HTMLVideoElement | null;
  /** Where the film starts: where the host left it (play-state.md). */
  readonly startPositionMs: number;
  /** Whether even the host's lowest quality cannot keep up, which everyone is told (D247 §8). */
  readonly cannotKeepUp: CannotKeepUp | undefined;
  /** How the film is given to the player, which the session is told (D371 §4). */
  readonly delivery?: PlaybackReport["delivery"] | undefined;
}

/**
 * The host's player in their Watch Together session, while this tab hosts one (D246 §5): the film
 * the host starts plays for everyone; the host's own play, pause and seeks are the group's; the
 * host's video leads the session, playing as it would alone, and the viewers catch up to it (D371). Leaving the player
 * leaves the film playing for the group, on the server's clock, the host's session page holding its
 * controls; Stop there, or another film the host plays, ends it (D364 §15, withdrawing D246 §5's stop
 * on leaving). The film played to its end on its leader's player, the host's or a guest's, with
 * nothing after it, the server stops it for the group (D516). The session's end, however it ends,
 * takes the page home, the film played on alone no more (D389 §1), but for its move to another of the
 * host's devices, which leaves the page here, its film paused (usePausesAsTheSessionMovesAway). With
 * no session it shows nothing and does nothing.
 */
export function HostPlaysTogether(props: HostPlayer): JSX.Element | null {
  // Started on this device or another of the host's, had back from the server (D267 §2).
  const membership = useMembership(tabStorage, "host");
  const over = useHostsSessionOver();
  usePausesAsTheSessionMovesAway(props.video, membership?.sessionId);
  if (membership === undefined) {
    return null;
  }
  return (
    <HostLeading
      key={membership.credential}
      {...props}
      membership={membership}
      onOver={(reason, movedTo) => {
        over(membership.sessionId, reason, movedTo);
      }}
    />
  );
}

/** The host's player, leading the session it is connected to. */
function HostLeading(
  props: HostPlayer & {
    readonly membership: Membership;
    readonly onOver: (reason: TogetherEndReason, movedTo: string | undefined) => void;
  },
): JSX.Element {
  const { t } = useTranslation();
  const token = useToken();
  const { connection, snapshot } = useTogether({
    credential: props.membership.credential,
    sessionToken: token,
    role: "video", // the host's player
  });
  const { fileId, video, startPositionMs, onOver, delivery } = props;
  const isWelcomed = snapshot?.status === "connected";
  // A session started over a paused film puts it on paused: it stays paused (the owner, 2026-11-23).
  // A film just opened stands paused too, until its start gate plays it: that is meant to play, not
  // paused (isPausedAsAsked), or every session's first film would wait paused (2026-11-25).
  useLeadingPlayer({
    connection,
    isWelcomed,
    fileId,
    video,
    startPositionMs,
    delivery,
    isPutOnPaused: "asAsked",
  });
  useToldCannotKeepUp(connection, props.cannotKeepUp);
  useGoesToAFilmPutOnForTheGroup(snapshot, fileId);
  const endMovedTo = snapshot?.endMovedTo;
  const overHere = useCallback(
    (reason: TogetherEndReason) => {
      onOver(reason, endMovedTo);
    },
    [onOver, endMovedTo],
  );
  useOverWhenEnded(snapshot, overHere, "unsaid");
  return (
    <div className="together-host">
      <OnTheFilmsStage video={video}>
        <SoundOn video={video} connection={connection} />
      </OnTheFilmsStage>
      <NewsOfOthers snapshot={snapshot} video={video} />
      <TogetherPanel>
        <OnlyOnThePanelsPage>
          <p>{t("together.hostPlaying")}</p>
        </OnlyOnThePanelsPage>
        <TogetherNews snapshot={snapshot} />
        <HostVoiceControls />
      </TogetherPanel>
    </div>
  );
}

/**
 * The tap that turns the host's film's sound on, while the browser plays it muted: it refuses a
 * film's sound that no recent tap started, as after the host's page is loaded again, and the film
 * played on for the group with no sound and nothing said why (the owner's test, 2026-10-12).
 */
function SoundOn(props: {
  readonly video: HTMLVideoElement | null;
  readonly connection: TogetherConnection | undefined;
}): JSX.Element | null {
  const { video, connection } = props;
  const { isMuted, setIsMuted } = useMutedByTheBrowser(video);
  if (!isMuted || video === null || connection === undefined) {
    return null;
  }
  return (
    <SoundOnPill
      onPress={() => {
        soundOnAtTap(video, connection);
        setIsMuted(false);
      }}
    />
  );
}
