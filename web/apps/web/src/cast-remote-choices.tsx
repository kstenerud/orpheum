// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";
import "./cast-words.ts";

import type { PlaybackPicture } from "@orpheum/sdk/playback-picture";
import type { PlaybackSound, PlayerSoundRangeMode } from "@orpheum/sdk/playback-sound";
import type { PlaybackReport } from "@orpheum/sdk/together";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
} from "@orpheum/sdk/together-connection-abilities";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { audioTrackLabel } from "./audio-tracks.tsx";
import { useDataSaverFromTheRemote } from "./cast-remote-data-saver.tsx";
import { useRenameFromTheRemote } from "./cast-remote-rename.tsx";
import { useReportFromTheRemote } from "./cast-remote-report.tsx";
import { useTestersFromTheRemote } from "./cast-remote-testers.tsx";
import { ListEntry } from "./list-box.tsx";
import { PlayOriginal } from "./play-original.tsx";
import { InDebugDrawer } from "./debug-tools.tsx";
import {
  ChoicesSubmenu,
  KeptOpen,
  MoreMenuOf,
  SoundMenuOf,
  SubtitlesMenuOf,
} from "./over-video-menu.tsx";
import type { ActionChoice } from "./route-chooser.tsx";
import { useSessionVoice } from "./session-voice.ts";
import { SoundRangeModeEntries, SoundTimingHeading } from "./sound-menu.tsx";
import { VolumeEntries } from "./volume-row.tsx";
import { deviceTimingText, SoundOffsetInput } from "./sound-offset-input.tsx";
import { useAsPressed } from "./as-pressed.ts";
import { Switch } from "./switch.tsx";
import { FindSubtitlesDialog, FindSubtitlesOption } from "./find-subtitles-dialog.tsx";
import { RemoteSubtitleTiming } from "./cast-remote-subtitle-timing.tsx";
import { useKeptByTheSender, type ReceiverChoices } from "./cast-remote-keep.ts";
import { StatusNote } from "./status-note.tsx";
import { useLive } from "./page-live.ts";
import type { PlayerSound, RemoteReport } from "./playback-target.ts";

/** The remote has no overlay to hold shown while a menu is open, as the film's has. */
export function noOverlay(): void {
  // Nothing over the remote waits on a menu.
}

/**
 * The cast's remote's menus, the full-screen overlay's (player-menus.tsx) over the receiver (D444,
 * amending D440 §5), drawn as the player's are wherever the receiver can do what they do (the owner,
 * 2026-11-23: "I want the interfaces to look as similar as possible, aside from things that can't be
 * done due to a device or circumstances"): no Talk, which stands in the bar (D787 §8); 🔊, the receiver's
 * Sound rows (the dialogue boost, Dynamic range and, under Sound timing, That device's timing, the
 * receiver having no settings page of its own; D774 §12), under the film's level on the receiver
 * wherever it says a film channel, the Voices ↔ Film slider while this page's session has others'
 * voices to mix (ReceiverSoundMenu, D820 §1); 💬 Audio & subtitles, the receiver's
 * sound tracks, subtitle tracks, their timing while a subtitle is on, and Find subtitles (R61); ⚙,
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
  readonly connection: ReceiverChoices | undefined;
  /** The film and session ⚙'s Report a problem takes the receiver's playback from (D524 §2). */
  readonly report?: RemoteReport | undefined;
  /** The castee's film level as this page sets it, which 🔊's volume sets beside the voices'. */
  readonly sound?: PlayerSound | undefined;
  /** Told whether 🔊 is open, for an overlay to hold its time (D407 §6). */
  readonly onOpenChange?: ((isOpen: boolean) => void) | undefined;
}): JSX.Element {
  const { playback } = props;
  const reporting = useReportFromTheRemote(props.report, playback);
  const testing = useTestersFromTheRemote(playback);
  // Find subtitles, the one dialog a remote's menu opens.
  const [isFinding, setIsFinding] = useState(false);
  const { sending } = useLive();
  const saving = useDataSaverFromTheRemote();
  const renaming = useRenameFromTheRemote();
  const fileId = sending?.fileId ?? 0;
  // Each choice the person keeps, kept here where the receiver cannot keep it (cast-remote-keep.ts).
  const { connection, problem } = useKeptByTheSender(props.connection, sending);
  const closed = (): void => {
    setIsFinding(false);
  };
  return (
    <>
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
      {connection === undefined ? null : (
        <ReceiverChoicesMenus
          playback={playback}
          connection={connection}
          fileId={fileId}
          onFindSubtitles={() => {
            setIsFinding(true);
          }}
        />
      )}
      <ReceiverMore
        playback={playback}
        connection={connection}
        dataSaver={saving.entry}
        testers={testing.entry}
        report={reporting.entry}
        rename={renaming.entry}
      />
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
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

/** 💬 over what the receiver says of its picture and its sound tracks, where it says them. */
function ReceiverChoicesMenus(props: {
  readonly playback: PlaybackReport | undefined;
  readonly connection: ReceiverChoices;
  /** The receiver's file, 0 while the remote knows none. */
  readonly fileId: number;
  readonly onFindSubtitles: () => void;
}): JSX.Element | null {
  const { connection, fileId, onFindSubtitles } = props;
  const picture = props.playback?.picture;
  const audio = useReceiverAudioChoices(props.playback?.sound, connection);
  if (picture === undefined && audio.length < 2) {
    return null;
  }
  return (
    <ReceiverSubtitles
      picture={picture}
      connection={connection}
      audio={audio}
      onFind={fileId === 0 || picture === undefined ? undefined : onFindSubtitles}
    />
  );
}

/** The receiver's sound tracks as 💬's Sound track lists them, none until it says them. */
function useReceiverAudioChoices(
  sound: PlaybackSound | undefined,
  connection: CarriesSoundChoices,
): readonly ActionChoice[] {
  const { t, i18n } = useTranslation();
  const words = {
    unknownLanguage: t("play.audio.unknownLanguage"),
    commentary: t("play.audio.commentary"),
    described: t("play.audio.described"),
  };
  return (sound?.audioTracks ?? []).map((track) => ({
    key: String(track.streamId),
    label: audioTrackLabel(track, i18n.language, words),
    isCurrent: track.streamId === sound?.audioStreamId,
    onChoose: () => {
      connection.chooseSound({ kind: "audioTrack", streamId: track.streamId });
    },
  }));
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
 * 💬 Audio & subtitles over the receiver's tracks as its own menus name them, as the player's is
 * (audio-and-subtitles-menu.tsx, R61): its sound tracks where it has more than one; its subtitles,
 * Off first; their timing while one is on; and Find subtitles where the remote knows the file;
 * nothing where it offers no choice and none can be found.
 */
function ReceiverSubtitles(props: {
  /** What the receiver says of its picture, undefined until it says it: then no subtitles. */
  readonly picture: PlaybackPicture | undefined;
  readonly connection: CarriesPictureChoices;
  /** The receiver's sound tracks, none where they are not the remote's to choose. */
  readonly audio?: readonly ActionChoice[];
  readonly onFind: (() => void) | undefined;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { picture, connection, onFind } = props;
  const audio = props.audio ?? [];
  const options = subtitleChoices(picture, connection, t("play.subtitles.off"));
  if (audio.length < 2 && options.length < 2 && onFind === undefined) {
    return null;
  }
  return (
    <SubtitlesMenuOf onOpenChange={noOverlay}>
      <ChoicesSubmenu name={t("play.audio.menu")} choices={audio} />
      <ChoicesSubmenu name={t("play.subtitles.label")} choices={options} />
      {picture?.subtitleKey === undefined ? null : (
        <RemoteSubtitleTiming offsetMs={picture.subtitleOffsetMs} connection={connection} />
      )}
      {onFind === undefined ? null : <FindSubtitlesOption onFind={onFind} />}
    </SubtitlesMenuOf>
  );
}

/** The receiver's subtitles as 💬's Subtitles lists them, Off first; none before it says them. */
function subtitleChoices(
  picture: PlaybackPicture | undefined,
  connection: CarriesPictureChoices,
  offLabel: string,
): ActionChoice[] {
  if (picture === undefined) {
    return [];
  }
  const choose = (key: string | undefined) => (): void => {
    connection.choosePicture({ kind: "subtitles", key });
  };
  return [
    { key: "", label: offLabel, isCurrent: picture.subtitleKey === undefined },
    ...picture.subtitles.map((each) => ({
      key: each.key,
      label: each.label,
      isCurrent: each.key === picture.subtitleKey,
    })),
  ].map((each) => ({ ...each, onChoose: choose(each.key === "" ? undefined : each.key) }));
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
