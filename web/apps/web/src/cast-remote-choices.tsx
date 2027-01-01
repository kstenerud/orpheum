// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";
import "./cast-words.ts";

import type { PlaybackSound, PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import type { PlaybackReport } from "@orpheum/sdk/together";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
} from "@orpheum/sdk/together-connection-abilities";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { useDataSaverFromTheRemote } from "./cast-remote-data-saver.tsx";
import { useRenameFromTheRemote } from "./cast-remote-rename.tsx";
import { useReportFromTheRemote } from "./cast-remote-report.tsx";
import { useTestersFromTheRemote } from "./cast-remote-testers.tsx";
import { ListEntry } from "./list-box.tsx";
import { PlayOriginal } from "./play-original.tsx";
import { InDebugDrawer } from "./debug-tools.tsx";
import { KeptOpen, MoreMenuOf, SoundMenuOf } from "./over-video-menu.tsx";
import { useSessionVoice } from "./session-voice.ts";
import { SoundRangeModeEntries, SoundTimingHeading } from "./sound-menu.tsx";
import { VolumeEntries } from "./volume-row.tsx";
import { deviceTimingText, SoundOffsetInput } from "./sound-offset-input.tsx";
import { useAsPressed } from "./as-pressed.ts";
import { Switch } from "./switch.tsx";
import { FindSubtitlesDialog } from "./find-subtitles-dialog.tsx";
import { AudioAndSubtitlesMenu } from "./audio-and-subtitles-menu.tsx";
import type { ReceiverChoices } from "./cast-remote-keep.ts";
import { StatusNote } from "./status-note.tsx";
import { TalkOverTheFilm } from "./together-voice.tsx";
import { useLive } from "./page-live.ts";
import type { PlayerSound, RemoteReport, TargetTracks } from "./playback-target.ts";

/** The remote has no overlay to hold shown while a menu is open, as the film's has. */
export function noOverlay(): void {
  // Nothing over the remote waits on a menu.
}

/**
 * The cast's remote's menus, the full-screen overlay's (player-menus.tsx) over the receiver (D444,
 * amending D440 §5), drawn as the player's are wherever the receiver can do what they do (the owner,
 * 2026-11-23: "I want the interfaces to look as similar as possible, aside from things that can't be
 * done due to a device or circumstances"): Talk first, as the player's, no bar being drawn on a Play page
 * (TalkOverTheFilm, D913 §2, amending D787 §8); 🔊, the receiver's
 * Sound rows (the dialogue boost, Dynamic range and, under Sound timing, That device's timing, the
 * receiver having no settings page of its own; D774 §12), under the film's level on the receiver
 * wherever it says a film channel, the Voices ↔ Film slider while this page's session has others'
 * voices to mix (ReceiverSoundMenu, D820 §1); 💬 Audio & subtitles, the player's one body over
 * the castee's tracks (AudioAndSubtitlesMenu, D903 §2), and Find subtitles (R61); ⚙,
 * Data saver over the receiver (D850 §3), For testers, Report a problem and Rename this screen… where
 * it is one of the person's own devices (D817 §1), with no Sound (D774 §12). Each choice is sent to
 * the receiver in the cast's session (D434), which carries it out as its own press and says how it stands after: a Fire TV's
 * own controls are hidden while it is controlled (D407 §12; the owner, VQ116's run). Neither the bare
 * player nor Start over: the bar's ⏮ covers the start (the owner, 2026-11-07). A menu with nothing in
 * it is not drawn (the owner: "Any button that would have nothing in its submenu should not display
 * at all"). Each waits for the receiver to say it. The film's level on the receiver is worked in 🔊
 * as on the phone's pad (useReceiverFilmSound, D820 §1, §2).
 */
export function RemoteMenus(props: {
  readonly playback: PlaybackReport | undefined;
  /** The connection each choice is sent and kept through (useKeptByTheSender, the target's). */
  readonly connection: ReceiverChoices | undefined;
  /** The castee's tracks, 💬's body (D903 §2), and why keeping the last choice failed. */
  readonly tracks: TargetTracks;
  /** The film and session ⚙'s Report a problem takes the receiver's playback from (D524 §2). */
  readonly report?: RemoteReport | undefined;
  /** The castee's film level as this page sets it, which 🔊's volume sets beside the voices'. */
  readonly sound?: PlayerSound | undefined;
  /** Told whether 🔊 is open, for an overlay to hold its time (D407 §6). */
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
}): JSX.Element {
  const { playback, connection, tracks } = props;
  const reporting = useReportFromTheRemote(props.report, playback);
  const testing = useTestersFromTheRemote(playback, tracks);
  // Find subtitles, the one dialog a remote's menu opens.
  const [isFinding, setIsFinding] = useState(false);
  const { sending } = useLive();
  const saving = useDataSaverFromTheRemote();
  const renaming = useRenameFromTheRemote();
  const fileId = sending?.fileId ?? 0;
  const closed = (): void => {
    setIsFinding(false);
  };
  return (
    <>
      <TalkOverTheFilm />
      {saving.dialog}
      {reporting.dialog}
      {testing.dialog}
      {renaming.dialog}
      <ReceiverSoundMenu
        sound={playback?.sound}
        connection={connection}
        castee={props.sound}
        onOpenChange={props.onOpenChange ?? noOverlay}
      />
      <AudioAndSubtitlesMenu
        tracks={tracks}
        // Offered for any film cast, before the receiver says what it shows: the search is of the
        // file, and the receiver is only told one was fetched (the owner, 2027-01-01: a Chromecast's
        // cast left the person no Find subtitles).
        onFind={
          fileId === 0 || connection === undefined
            ? undefined
            : () => {
                setIsFinding(true);
              }
        }
        onOpenChange={noOverlay}
      />
      <ReceiverMore
        playback={playback}
        connection={connection}
        dataSaver={saving.entry}
        testers={testing.entry}
        report={reporting.entry}
        rename={renaming.entry}
      />
      {tracks.problem === undefined ? null : (
        <StatusNote told={{ kind: "problem", text: tracks.problem }} />
      )}
      {connection === undefined || !isFinding ? null : (
        <RemoteFindSubtitles fileId={fileId} connection={connection} onClose={closed} />
      )}
    </>
  );
}

/** Find subtitles, opened from the remote's 💬, over the receiver's file. */
function RemoteFindSubtitles(props: {
  readonly fileId: number;
  readonly connection: CarriesPictureChoices;
  readonly onClose: () => void;
}): JSX.Element {
  return (
    <FindSubtitlesDialog
      fileId={props.fileId}
      onFetched={() => {
        props.connection.choosePicture({ kind: "subtitleFetched" });
      }}
      onClose={props.onClose}
    />
  );
}

/**
 * ⚙ over the receiver's film: Data saver over the receiver (D850 §3), For testers over it (D851 §1),
 * then Report a problem, its Sound in 🔊 (D774 §12), then Rename this screen… (D817 §1); and the
 * original, where its file can play as it is, in the Debug drawer (R72), not the menu; no How it
 * plays on the remote (R44); nothing until the receiver says how it plays or that the original can.
 */
function ReceiverMore(props: {
  readonly playback: PlaybackReport | undefined;
  readonly connection: ReceiverChoices | undefined;
  /** ⚙'s Data saver, over the receiver (D850 §3), first in the menu; it draws nothing with no rungs. */
  readonly dataSaver: JSX.Element | null;
  /** ⚙'s For testers, over the receiver (D851 §1), in the menu where it has said how it plays. */
  readonly testers: JSX.Element | null;
  /** ⚙'s Report a problem, in the menu where the receiver has said how it plays. */
  readonly report: JSX.Element | null;
  /** ⚙'s Rename this screen…, where the screen is one of the person's own devices (D817 §1). */
  readonly rename: JSX.Element | null;
}): JSX.Element | null {
  const { playback, connection, dataSaver, testers, report, rename } = props;
  const original =
    connection !== undefined && playback?.picture?.canPlayOriginal === true
      ? connection
      : undefined;
  if (playback === undefined && original === undefined) {
    return null;
  }
  return (
    <>
      {testers === null && report === null ? null : (
        <MoreMenuOf onOpenChange={noOverlay}>
          {dataSaver}
          {testers}
          {report}
          {rename}
        </MoreMenuOf>
      )}
      {original === undefined ? null : (
        <InDebugDrawer>
          <PlayOriginal
            onChosen={() => {
              original.choosePicture({ kind: "original" });
            }}
          />
        </InDebugDrawer>
      )}
    </>
  );
}

/**
 * The remote's 🔊 (D774 §12), as the player's is (player-menus.tsx's SoundMenu): the castee's film
 * level and mute wherever the receiver says a film channel (castee, useReceiverFilmSound), on every
 * device (D820 §1, amending D548 §6): the Voices ↔ Film slider while this page's session has others'
 * voices to mix, the film's slider alone otherwise (VolumeEntries, D440 §2, D768 §5); then the
 * receiver's Sound rows where it says any (ReceiverSoundRows). Not drawn where it would hold neither.
 */
function ReceiverSoundMenu(props: {
  readonly sound: PlaybackSound | undefined;
  readonly connection: CarriesSoundChoices | undefined;
  readonly castee: PlayerSound | undefined;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element | null {
  const { sound, connection, castee: volume } = props;
  const voice = useSessionVoice();
  const rows = receiverRowsOf(sound, connection);
  if (volume === undefined && rows === undefined) {
    return null;
  }
  return (
    <SoundMenuOf
      isSilent={volume !== undefined && (volume.isMuted || volume.volume === 0)}
      onOpenChange={props.onOpenChange}
    >
      {volume === undefined ? null : <VolumeEntries sound={volume} voice={voice} />}
      {rows === undefined ? null : (
        <ReceiverSoundRows sound={rows.sound} connection={rows.connection} />
      )}
    </SoundMenuOf>
  );
}

/** The receiver's sound and the way to choose it, where it says a Sound row to draw; else undefined. */
function receiverRowsOf(
  sound: PlaybackSound | undefined,
  connection: CarriesSoundChoices | undefined,
): { readonly sound: PlaybackSound; readonly connection: CarriesSoundChoices } | undefined {
  return sound !== undefined && connection !== undefined && hasSoundChoices(sound)
    ? { sound, connection }
    : undefined;
}

/**
 * 🔊's Sound rows over the receiver's sound, as the player's are (sound-menu.tsx's SoundRows): the
 * dialogue boost where its film has a boosted mix, Dynamic range where the receiver says its device's
 * (D598 §3), and, under Sound timing, That device's timing where it says one. Not the file's own
 * timing (D537): the owner removed it from the remote, 2026-12-08.
 */
function ReceiverSoundRows(props: {
  readonly sound: PlaybackSound;
  readonly connection: CarriesSoundChoices;
}): JSX.Element {
  const { t } = useTranslation();
  const { sound, connection } = props;
  return (
    <>
      {sound.isBoostOn === undefined ? null : (
        <ListEntry>
          <RemoteSwitch
            label={t("play.boost")}
            isOn={sound.isBoostOn}
            onSwitched={(isOn) => {
              connection.chooseSound({ kind: "boost", isOn });
            }}
          />
        </ListEntry>
      )}
      <ReceiverSoundRangeMode sound={sound} connection={connection} />
      <ReceiverSoundTiming sound={sound} connection={connection} />
    </>
  );
}

/** Whether the receiver says any of 🔊's Sound choices: the boost, its range or its timing. */
function hasSoundChoices(sound: PlaybackSound): boolean {
  return (
    sound.isBoostOn !== undefined ||
    sound.soundRangeMode !== undefined ||
    sound.soundOffsetMs !== undefined
  );
}

/** 🔊's Dynamic range on the remote, where the receiver says its device's (D598 §3). */
function ReceiverSoundRangeMode(props: {
  readonly sound: PlaybackSound;
  readonly connection: CarriesSoundChoices;
}): JSX.Element | null {
  const { sound, connection } = props;
  if (sound.soundRangeMode === undefined) {
    return null;
  }
  const state = {
    current: sound.soundRangeMode,
    choose: (range: PlayerSoundRangeMode) => {
      connection.chooseSound({ kind: "soundRangeMode", mode: range });
    },
    problem: undefined,
  };
  return <SoundRangeModeEntries state={state} />;
}

/** 🔊's Sound timing on the remote: That device's timing, where the receiver says one. */
function ReceiverSoundTiming(props: {
  readonly sound: PlaybackSound;
  readonly connection: CarriesSoundChoices;
}): JSX.Element | null {
  const { sound, connection } = props;
  if (sound.soundOffsetMs === undefined) {
    return null;
  }
  return (
    <>
      <SoundTimingHeading />
      <KeptOpen>
        <RemoteSoundOffset ms={sound.soundOffsetMs} connection={connection} />
      </KeptOpen>
    </>
  );
}

/**
 * The receiver's sound timing, for a TV that plays its sound late (the owner, 2026-11-06: "Put a
 * control in watch together and cast so that I can adjust the sound timing"): as the receiver said
 * it stands, each arrow moving it a step from there or a number typed setting it, which the receiver
 * keeps with its device as its own press. As an entry of 🔊's list under Sound timing, the player's
 * stepper (SoundOffsetInput), "That device" leading it, as the player's "This device" does.
 */
function RemoteSoundOffset(props: {
  readonly ms: number;
  readonly connection: CarriesSoundChoices;
}): JSX.Element {
  const { t } = useTranslation();
  const { connection } = props;
  const [ms, press] = useAsPressed(props.ms, (next) => {
    connection.chooseSound({ kind: "soundOffset", ms: next });
  });
  return (
    <SoundOffsetInput
      label={t("cast.soundOffset.thatDevice")}
      fieldLabel={t("cast.soundOffset.field")}
      valueText={deviceTimingText(t, ms, "thatDevice")}
      ms={ms}
      stepLabels={{
        earlier: t("cast.soundOffset.thatDeviceEarlier"),
        later: t("cast.soundOffset.thatDeviceLater"),
      }}
      onChange={press}
    />
  );
}

/**
 * One of the receiver's switches on the remote (switch.tsx): as the receiver said it stands, and as
 * pressed here until the receiver says it (useAsPressed).
 */
function RemoteSwitch(props: {
  readonly label: string;
  readonly isOn: boolean;
  readonly onSwitched: (isOn: boolean) => void;
}): JSX.Element {
  const [isOn, press] = useAsPressed(props.isOn, props.onSwitched);
  return <Switch label={props.label} isOn={isOn} onSwitch={press} />;
}
