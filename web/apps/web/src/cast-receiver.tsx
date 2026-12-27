// SPDX-License-Identifier: MPL-2.0

import "./cast.css";
import "./cast-words.ts";

import type { CastToReceive } from "@orpheum/sdk/live-messages";
import type { CannotKeepUp, PlaybackReport } from "@orpheum/sdk/together";
import { castReportEveryMs, type TogetherConnection } from "@orpheum/sdk/together-connection";
import type { CarriesSoundChoices } from "@orpheum/sdk/together-connection-abilities";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { use, useMemo, useState, type JSX } from "react";

import { SoundOnPill } from "./sound-on-pill.tsx";
import { useReadyAtTheEnd, type Receiving } from "./cast-receiver-moves.ts";
import {
  useFilmChannelWorkedByTheRemote,
  useSoundWorkedByTheRemote,
  useToldTheCastHowItPlays,
} from "./cast-receiver-sound.ts";
import { useNotesPlaybackHere } from "./playing-here.ts";
import { useServices, useToken } from "./services.ts";
import { HostPlaysTogether } from "./together-host.tsx";
import { OwnPlays } from "./together-own.tsx";
import { useMembership } from "./together-membership.ts";
import { tabStorage } from "./browser-storage.ts";
import { OnTheFilmsStage } from "./together-over-the-film.tsx";
import { SoundPanelContext } from "./sound-panel.ts";
import { usePictureWorkedByTheRemote } from "./cast-receiver-picture.ts";
import { useTogether } from "./use-together.ts";
import { useLive } from "./page-live.ts";
import {
  useBackStaysHere,
  useClicksPauseOrPlay,
  useSoundOnAtAnyPress,
} from "./cast-receiver-presses.ts";
import { useFillsTheWindow } from "./cast-receiver-screen.ts";
import { useEndsAsTheCastDoes, useToldHowItStarted } from "./cast-receiver-session.ts";
import { useCastStateTold } from "./cast-state-told.ts";
import { useLeadingPlayer } from "./together-leading.ts";

/** The cast this device receives of fileId, while it does, and how it ends here (D337). */
export function useReceiving(fileId: number): Receiving | undefined {
  const { receiving, answer, leaveReceiving } = useLive();
  return useMemo(() => {
    if (receiving?.fileId !== fileId) {
      return undefined;
    }
    const its = answer?.castId === receiving.castId ? answer : undefined;
    return {
      cast: receiving,
      onLeave: leaveReceiving,
      ...(its === undefined ? {} : { answer: its }),
    };
  }, [receiving, answer, fileId, leaveReceiving]);
}

/**
 * What plays along with the Play page's video: the cast this device receives, else the host's Watch
 * Together session while this tab hosts one, else the device's own session (D829); a cast plays in
 * its sender device's own session, the receiver joined to it (D841); a guest's film played away from their session's is played through it
 * too (D829 §7). Each is a session the video leads (D88).
 */
export function PlaysAlong(props: {
  readonly receiving: Receiving | undefined;
  readonly fileId: number;
  readonly video: HTMLVideoElement | null;
  readonly startPositionMs: number;
  readonly cannotKeepUp: CannotKeepUp | undefined;
  /** Whether an episode plays after the film, which its Up next plays (plans/up-next.md). */
  readonly hasNext: boolean;
  /** How the film is given to the player, which its session is told (D371 §4). */
  readonly delivery?: PlaybackReport["delivery"] | undefined;
  /** The playback the film plays by, which a cast's remote's problem report names (E6). */
  readonly playbackId?: number | undefined;
}): JSX.Element {
  const { receiving, hasNext, playbackId, ...player } = props;
  // The playback this device plays its own film by, which the page's freezes name (E6).
  useNotesPlaybackHere(receiving === undefined ? playbackId : undefined);
  const isHosting = useMembership(tabStorage, "host") !== undefined;
  // The film this video led a Watch Together session with: ended here, it plays on alone from where
  // it stands, not from where the device's own session held it as the page began (R25).
  const [ledTogetherFileId, setLedTogetherFileId] = useState<number | undefined>(undefined);
  if (isHosting && ledTogetherFileId !== player.fileId) {
    setLedTogetherFileId(player.fileId);
  }
  return receiving === undefined ? (
    <>
      <HostPlaysTogether {...player} />
      {isHosting ? null : (
        <OwnPlays
          {...player}
          playbackId={playbackId}
          isPlayedOn={ledTogetherFileId === player.fileId}
        />
      )}
    </>
  ) : (
    <CastReceiver
      key={receiving.cast.castId}
      receiving={receiving}
      hasNext={hasNext}
      playbackId={playbackId}
      {...player}
    />
  );
}

/**
 * The receiver of a cast (D337 §3–§7, D338; plans/cast-to-device.md §4, §6): its video leads the
 * cast's session of one, from where the sender stood, filling the window, with a television's player
 * controls over it (the Play page's composition), "From ‹sender›" beside its Stop casting here; its own
 * controls and media keys go on working, and every change of theirs reaches the remote as the
 * session's. While its person hosts Watch Together, its video leads that session instead, as their
 * player, so what they play plays for the group, the cast's session told only how it ends (D364 §11).
 * Nothing pressed here ends the cast, nor does leaving full screen: the device that cast ends it
 * (ControlledMode). Every end, stopped by the remote among them, sends it home (D384 §1); at the film's end it
 * plays the next episode as the sender would (Up next, plans/up-next.md), and where none plays next
 * it waits ready for the next video (D364 §5).
 */
export function CastReceiver(props: {
  readonly receiving: Receiving;
  readonly fileId: number;
  readonly video: HTMLVideoElement | null;
  readonly startPositionMs: number;
  /** Whether an episode plays after the film, whose Up next moves the cast on to it at its end. */
  readonly hasNext?: boolean;
  /** How the film is given to the player, which the remote shows (D371 §4). */
  readonly delivery?: PlaybackReport["delivery"] | undefined;
  /** The playback the film plays by, which the remote's problem report names (E6). */
  readonly playbackId?: number | undefined;
}): JSX.Element {
  const { cast, onLeave } = props.receiving;
  const { video, fileId } = props;
  const soundPanel = use(SoundPanelContext); // its sound controls, the remote's too (sound-panel.ts)
  const { connection, isWelcomed, snapshot, castConnection } = useReceiversSessions(cast);
  const picturePanel = usePictureWorkedByTheRemote({ cast: castConnection, led: connection });
  useLeadingPlayer({
    connection,
    isWelcomed,
    fileId,
    video,
    startPositionMs: props.startPositionMs,
    putOnPositionMs: cast.positionMs,
    isPutOnPaused: cast.isPaused === true,
    delivery: props.delivery,
    playbackId: props.playbackId,
    readSound: soundPanel?.read,
    readPicture: picturePanel?.read,
  });
  useSoundWorkedByTheRemote({ cast: castConnection, led: connection, panel: soundPanel });
  useFilmChannelWorkedByTheRemote(video);
  useToldTheCastHowItPlays({
    cast: castConnection === connection ? undefined : castConnection,
    video,
    delivery: props.delivery,
    playbackId: props.playbackId,
    panel: soundPanel,
  });
  useFillsTheWindow(video);
  useCastStateTold(castConnection, "running"); // taken and put on: its remote shows it (D555 §4)
  useToldHowItStarted({ connection, isWelcomed, video, answer: props.receiving.answer });
  useEndsAsTheCastDoes(snapshot?.status === "ended" ? snapshot.endReason : undefined, onLeave);
  useReadyAtTheEnd({ receiving: props.receiving, video, hasNext: props.hasNext === true });
  return (
    <>
      <SoundAtAnyPress video={video} connection={connection} />
      <ControlledMode />
    </>
  );
}

/**
 * The sessions a cast's receiver is in: the cast's own, which says how it ends, and the one its video
 * leads, the cast's or, while its person hosts Watch Together, that session, as their player (D364
 * §11), the cast's then joined as a panel, playing nothing. A cast that is its person's part in a
 * Watch Together session, handed the one credential for both (D555 §2), is in that one session
 * alone, as their playing device. Gives the led session's connection and whether it is welcomed,
 * and the cast's own snapshot and connection, which its remote works.
 */
function useReceiversSessions(cast: CastToReceive): {
  readonly connection: (TogetherConnection & CarriesSoundChoices) | undefined;
  readonly isWelcomed: boolean;
  readonly snapshot: TogetherSnapshot | undefined;
  readonly castConnection: ReturnType<typeof useTogether>["connection"];
} {
  const token = useToken();
  // A guest's part is followed from the ready page (cast-ready.tsx); a film of the cast's own leads it.
  const isOne = cast.togetherCredential === cast.membershipCredential;
  const isLeadingHosted =
    !isOne && cast.togetherCredential !== undefined && cast.isTogetherFollower !== true;
  const castSession = useTogether({
    credential: cast.membershipCredential,
    sessionToken: token,
    role: isLeadingHosted ? "panel" : "video",
    stateEveryMs: castReportEveryMs, // its silence ends the cast (D555 §3)
  });
  const hosted = useTogether({
    credential: isOne ? undefined : cast.togetherCredential,
    sessionToken: token,
    role: "video", // the hosted film it plays
  });
  const led = isLeadingHosted ? hosted : castSession;
  return {
    connection: led.connection,
    isWelcomed: led.snapshot?.status === "connected",
    snapshot: castSession.snapshot,
    castConnection: castSession.connection,
  };
}

/**
 * The sound turned on at the receiver's first press while the browser plays its film muted (D358
 * §5, D468 §4): it refused the film's sound, though the page was pressed (a policy, or a browser that
 * wants its press on the video itself). A line over the film says so ("Press OK to turn the sound on" on a
 * television), and the first press answers it: any key but those that are no press to a browser
 * (Escape, a modifier, a shortcut) or Back, which leaves full screen, and a click or a tap anywhere.
 * That press does nothing else, so OK does not pause the film, nor does a click OK makes after it
 * (samePressWithinMs).
 */
function SoundAtAnyPress(props: {
  readonly video: HTMLVideoElement | null;
  readonly connection: Pick<TogetherConnection, "note"> | undefined;
}): JSX.Element | null {
  const { video } = props;
  const isMuted = useSoundOnAtAnyPress(props);
  if (!isMuted || video === null) {
    return null;
  }
  return (
    <OnTheFilmsStage video={video}>
      <SoundOnPill />
    </OnTheFilmsStage>
  );
}

/**
 * The receiver's controlled mode, which draws nothing: who controls it is said by "From ‹sender›"
 * beside Stop casting here for the whole cast, so no "Controlled from" note fades from the corner
 * (the owner, 2026-12-18, D740's slice 12). Nothing pressed here ends the cast, and neither does
 * leaving full screen, a film playing or not: ending it stays with the device that cast (the owner,
 * 2026-11-07, the 11-20 batch's answer 4, amending D385 §1 and D338 §6, by which Back, Escape, OK
 * twice and full screen left took control back: Escape on a receiver with nothing playing ended the
 * cast). Back leaves full screen where the page is in it, as a Fire TV's Back and a desktop's Escape
 * do there unheard, and is the receiver's own otherwise, so it stays on its page; a click on the
 * video pauses or plays it.
 */
export function ControlledMode(): null {
  const { navigation } = useServices();
  useBackStaysHere(navigation);
  useClicksPauseOrPlay();
  return null;
}
