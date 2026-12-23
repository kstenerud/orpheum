// SPDX-License-Identifier: MPL-2.0

import { useIsFullScreen } from "./full-screen.ts";
import { NowPlayingBarDrawnContext } from "./now-playing-bar-drawn.ts";
import { useSessionVoice } from "./session-voice.ts";
import "./play-words.ts";

import type { PlaybackReport } from "@orpheum/sdk/together";
import { createContext, use, useState, type Context, type JSX, type RefObject } from "react";
import { useTranslation } from "react-i18next";

import { ForTestersContext, ForTestersShown } from "./for-testers.tsx";
import { DataSaverDialog, DataSaverOption, useIsWithinCap } from "./data-cap-choices.tsx";
import { InDebugDrawer } from "./debug-tools.tsx";
import { HowItPlays } from "./how-it-plays.tsx";
import { ListOption } from "./list-box.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { LinkDebugTools } from "./link-debug-tools.tsx";
import { OriginalMovedTo, OriginalWaits, PlayOriginal } from "./play-original.tsx";
import { IsAdminContext } from "./is-admin.ts";
import type { PlayerSound } from "./playback-target.ts";
import type { Control } from "./control-set.ts";
import { ProblemReportDialog } from "./problem-report.tsx";
import type { ReportedPlayback } from "./reported-playback.ts";
import { useReportOpeners } from "./player-menu-actions.ts";
import {
  SoundRows,
  soundRowsOf,
  type SoundMenuTiming,
  type SoundRowsShown,
} from "./sound-menu.tsx";
import { MoreMenuOf, SoundMenuOf } from "./over-video-menu.tsx";
import { FindSubtitlesDialog } from "./find-subtitles-dialog.tsx";
import { AudioAndSubtitlesMenu } from "./audio-and-subtitles-menu.tsx";
import { SessionTalk } from "./together-voice.tsx";
import { VolumeEntries } from "./volume-row.tsx";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";
import { useDialogEndedAtFullScreen, useMenuOpenTold, type OpenMenu } from "./player-menu-open.ts";

/**
 * What the page playing gives the overlay's menus beside the film's tracks (PlayerTracksContext):
 * the file, the device's sound timing it started with, how the film plays here (the Debug drawer's
 * How it plays, D444, R72), and what follows a subtitle fetched, the original chosen and the bare
 * player asked for (the last two where they are offered).
 */
export interface PlayerMenusWays {
  readonly fileId: number;
  /** The playback, by the number the core's log lines name it by, which a problem report carries. */
  readonly playbackId?: number | undefined;
  readonly soundOffsetMs: number;
  /** The file's own sound offset as the playback started (D537 §4); undefined where not given. */
  readonly fileSoundOffsetMs?: number | undefined;
  /** The film's own file's rate, kbit/s, which a data cap offers its original under (D491); 0 or absent where not known. */
  readonly fileBitRateKbps?: number | undefined;
  readonly playback?: PlaybackReport | undefined;
  /**
   * What follows a subtitle fetched; undefined where the page offers no Find subtitles: a Watch
   * Together guest by link, a fetch being kept as the person who fetched it.
   */
  readonly onSubtitleFetched: (() => void) | undefined;
  /**
   * Whether ⚙ offers Report a problem; undefined is yes. A Watch Together guest by link is offered
   * none, a report being kept as its person's and held to their hourly limit.
   */
  readonly isReportOffered?: boolean | undefined;
  /**
   * The headers Find subtitles asks by: a Watch Together guest's membership's, which reach the group's
   * film whatever the guest's own person reaches (D754 §6); undefined, the page's sign-in.
   */
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly onOriginalChosen?: (() => void) | undefined;
  /**
   * The height of the rung the film plays while the original chosen waits on the ladder for the link
   * to carry it (the decision's isOriginalWaitingForTheLink): the Debug drawer then says so in place
   * of offering it (D501 §3). Undefined while it does not wait.
   */
  readonly originalWaitsAtHeight?: number | undefined;
  /**
   * Whether the film moved up to the original chosen once the link carried it: the Debug drawer then
   * says so (D501 §3).
   */
  readonly isOnTheOriginal?: boolean | undefined;
  readonly onBare?: (() => void) | undefined;
}

/** The page's ways for the overlay's menus; undefined where the page gives none, a cast's receiver. */
export const PlayerMenusContext: Context<PlayerMenusWays | undefined> = createContext<
  PlayerMenusWays | undefined
>(undefined);

/**
 * The full-screen overlay's menus, the film's group of row 2's trailing one (D407 §1, §8; D740's two
 * groups): Talk first in a Watch Together session, on a device with a microphone (SessionTalk, D440
 * §3; board 22), where the bar does not draw it (NowPlayingBarDrawnContext); 🔊, the film's volume and the voices' where the overlay shows it (D407 §10, D440
 * §2), then the Sound rows (D774 §8, §12), drawn wherever either applies (SoundMenu); 💬 Audio &
 * subtitles, the film's audio tracks and its subtitles in one menu (R61); ⚙ (Settings), the rest of
 * what lies under the film on a device held upright out of full screen, hidden there wherever these
 * menus are drawn (overlay-held.tsx), with no Sound (D774 §12). Each opens on its
 * current choice with a choice either side in view where there are (DropDown, D408 §3). Each reads and writes the film's choices in
 * PlayerTracksContext, so a choice here is the one under the film. onOpenChange is told whether one
 * is open, for the overlay to hold its time and leave its presses to it (D407 §6). Find subtitles is
 * a dialog of its own, which a change of full screen closes, as it does a menu. No track's menu is
 * drawn where the page gives no tracks.
 */
export function PlayerMenus(props: {
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** The overlay's controls on this device (controlSet): which menus to draw. */
  readonly shown: readonly Control[];
  /** The film's sound, which 🔊's volume sets. */
  readonly sound?: PlayerSound | undefined;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element {
  const tracks = use(PlayerTracksContext);
  const ways = use(PlayerMenusContext);
  const [open, setOpen] = useState<OpenMenu | undefined>(undefined);
  const { onOpenChange, sound } = props;
  useMenuOpenTold(open !== undefined, onOpenChange);
  const endFinding = useDialogEndedAtFullScreen(setOpen);
  const hasTesters = use(ForTestersContext) !== undefined;
  const toldOf =
    (menu: OpenMenu) =>
    (isNowOpen: boolean): void => {
      setOpen((now) => openAfter(now, menu, isNowOpen));
    };
  const opens = (menu: OpenMenu) => (): void => {
    setOpen(menu);
  };
  const reportProblem = useReportOpeners(reportedWaysOf(ways), props.videoRef, setOpen);
  const rows = useSoundRows(props.shown, tracks, ways);
  return (
    <>
      <TalkOverTheFilm />
      <SoundMenu
        volume={props.shown.includes("volume") ? sound : undefined}
        rows={rows}
        videoRef={props.videoRef}
        onOpenChange={toldOf("volume")}
      />
      {tracks === undefined ? null : (
        <TrackMenus
          tracks={tracks}
          ways={ways}
          videoRef={props.videoRef}
          shown={props.shown}
          toldOf={toldOf}
          onFind={ways?.onSubtitleFetched === undefined ? undefined : opens("find")}
          onReport={reportProblem.open}
          onTesters={hasTesters ? opens("testers") : undefined}
          onDataSaver={opens("dataSaver")}
        />
      )}
      <MenuDialog
        open={open}
        ways={ways}
        videoRef={props.videoRef}
        reported={reportProblem.reported}
        onClose={() => {
          // Report a problem's close ends it too, not full screen's alone (endFinding): left open
          // here, it was closed on screen only, and choosing it again changed nothing.
          setOpen((now) => (now === "report" ? undefined : now));
          endFinding();
        }}
      />
    </>
  );
}

/** 🔊's Sound rows, where the overlay shows Sound and the film has tracks. */
function useSoundRows(
  shown: readonly Control[],
  tracks: PlayerTracks | undefined,
  ways: PlayerMenusWays | undefined,
): ReturnType<typeof soundRowsOf> | undefined {
  const isAdmin = use(IsAdminContext);
  return shown.includes("sound") && tracks !== undefined
    ? soundRowsOf(tracks, isAdmin, soundMenuTiming(ways))
    : undefined;
}

/**
 * The session's Talk over the film, but where the shell's bar of what plays is drawn under it and
 * the film is not full screen: the bar has it then, and one is enough (D782 §2).
 */
function TalkOverTheFilm(): JSX.Element | null {
  const isFullScreen = useIsFullScreen();
  const isTalkTheBars = use(NowPlayingBarDrawnContext) && !isFullScreen;
  return isTalkTheBars ? null : <SessionTalk isOverVideo />;
}

/** The dialog a menu opened, if one did: Find subtitles, Data saver, For testers or Report a problem. */
function MenuDialog(props: {
  readonly open: OpenMenu | undefined;
  readonly ways: PlayerMenusWays | undefined;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  /** The player's state as Report a problem was chosen. */
  readonly reported: ReportedPlayback | undefined;
  readonly onClose: () => void;
}): JSX.Element | null {
  const { open, ways, onClose } = props;
  if (open === "find" && ways?.onSubtitleFetched !== undefined) {
    return (
      <FindSubtitlesDialog
        fileId={ways.fileId}
        headers={ways.headers}
        onFetched={ways.onSubtitleFetched}
        onClose={onClose}
      />
    );
  }
  if (open === "dataSaver") {
    return <DataSaverDialog videoRef={props.videoRef} onClose={onClose} />;
  }
  if (open === "testers") {
    return <ForTestersDialog onClose={onClose} />;
  }
  return open === "report" ? (
    <ProblemReportDialog playback={props.reported} onClose={onClose} />
  ) : null;
}

/** 💬 and ⚙ among those shown, over the film's tracks (PlayerMenus). */
function TrackMenus(props: {
  readonly tracks: PlayerTracks;
  readonly ways: PlayerMenusWays | undefined;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly shown: readonly Control[];
  readonly toldOf: (menu: OpenMenu) => (isNowOpen: boolean) => void;
  readonly onFind: (() => void) | undefined;
  /** Opens ⚙'s Report a problem, where the page plays a film of its own (D524 §2). */
  readonly onReport: (() => void) | undefined;
  /** Opens ⚙'s For testers, where the player gives the panel (ForTestersContext). */
  readonly onTesters: (() => void) | undefined;
  /** Opens ⚙'s Data saver. */
  readonly onDataSaver: () => void;
}): JSX.Element {
  const { tracks, shown, toldOf } = props;
  return (
    <>
      {shown.includes("subtitles") || shown.includes("audio") ? (
        <AudioAndSubtitlesMenu
          tracks={tracks}
          onFind={props.onFind}
          onOpenChange={toldOf("subtitles")}
        />
      ) : null}
      {shown.includes("more") ? (
        <MoreMenu
          ways={props.ways}
          videoRef={props.videoRef}
          onReport={props.onReport}
          onTesters={props.onTesters}
          onDataSaver={props.onDataSaver}
          onOpenChange={toldOf("more")}
        />
      ) : null}
    </>
  );
}

/**
 * 🔊's file timing: the page's, where it plays a film of its own, This file from its ways;
 * none for a Watch Together guest or on a cast's receiver.
 */
function soundMenuTiming(ways: PlayerMenusWays | undefined): SoundMenuTiming | undefined {
  if (ways?.fileSoundOffsetMs === undefined) {
    return undefined;
  }
  return {
    deviceInitialMs: ways.soundOffsetMs,
    file: { fileId: ways.fileId, initialMs: ways.fileSoundOffsetMs },
  };
}

/**
 * 🔊 (D774 §8, §12; D407 §10, D440 §2): a menu over the film, opened by a press alone, never by a
 * hover nor by itself, holding the volume across its top where the overlay shows it (volume, the
 * film's mute and slider and, in a Watch Together session, the Voices ↔ Film slider; VolumeEntries),
 * then the Sound rows that were ⚙'s where the player has any (sound, SoundRows): the dialogue boost,
 * the dynamic range and an admin's file timing. Where neither applies it is not drawn, so it is
 * never empty (D774 §12). + and − move the film's volume from anywhere (player-commands.ts).
 */
export function SoundMenu(props: {
  readonly volume: PlayerSound | undefined;
  readonly rows: SoundRowsShown | undefined;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element | null {
  const { volume, rows } = props;
  const voice = useSessionVoice();
  if (volume === undefined && rows === undefined) {
    return null;
  }
  return (
    <SoundMenuOf
      isSilent={volume !== undefined && (volume.isMuted || volume.volume === 0)}
      onOpenChange={props.onOpenChange}
    >
      {volume === undefined ? null : <VolumeEntries sound={volume} voice={voice} />}
      {rows === undefined ? null : <SoundRows rows={rows} videoRef={props.videoRef} />}
    </SoundMenuOf>
  );
}

/** The menu open after menu tells it opened or closed, now open before. */
function openAfter(
  now: OpenMenu | undefined,
  menu: OpenMenu,
  isNowOpen: boolean,
): OpenMenu | undefined {
  if (isNowOpen) {
    return menu;
  }
  return now === menu ? undefined : now;
}

/**
 * ⚙ (D407 §8, Q8; D754 §7; R61): Data saver, which opens its pop-up, where the film plays on its
 * ladder (the owner, 2026-12-21); no Sound, which is 🔊's (D774 §8); For testers where the player gives it (item 9 of ui-audit-2026-11-04.md),
 * every person's (D755 §4); and Report a problem, its last row. A guest's too (D754 §6), with what
 * of it their page gives; no Start over, which the timeline does (D754 §7). How it plays, the
 * original file and the bare player are debug tools, in the Debug drawer (PlayerDebugTools, R70,
 * R72; D754 §7). Tracks and subtitles are 💬's (R61). Its buttons close it, as a choice does;
 * with no row, it is not drawn.
 */
function MoreMenu(props: {
  readonly ways: PlayerMenusWays | undefined;
  readonly videoRef: RefObject<HTMLVideoElement | null>;
  readonly onReport: (() => void) | undefined;
  readonly onTesters: (() => void) | undefined;
  readonly onDataSaver: () => void;
  readonly onOpenChange: (isOpen: boolean) => void;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { ways, videoRef, onReport, onTesters } = props;
  if (ways === undefined && onReport === undefined && onTesters === undefined) {
    return null;
  }
  return (
    <MoreMenuOf onOpenChange={props.onOpenChange}>
      {ways === undefined ? null : (
        <DataSaverOption videoRef={videoRef} onOpen={props.onDataSaver} />
      )}
      {onTesters === undefined ? null : (
        <ListOption onChoose={onTesters}>{t("play.forTesters.open")}</ListOption>
      )}
      {onReport === undefined ? null : (
        <ListOption onChoose={onReport}>{t("problemReport.open")}</ListOption>
      )}
    </MoreMenuOf>
  );
}

/**
 * The player's debug tools, in the Debug drawer while an admin's switch is on (R72): How it plays,
 * this device's playback and link (D444); the original file, chosen for this playback alone (D538
 * §10; the owner, 2026-10-29: "It's useful as a debug tool though"), which a device under a data cap
 * is offered only where the cap is at or above the file's rate (D491), or word that it waits for
 * the link or moved up to it (D501 §3); the bare player where the page offers it (D754 §7); and the
 * debug link's tools (D380). Nothing where the page gives no ways, nor while the switch is off.
 */
export function PlayerDebugTools(): JSX.Element {
  const ways = use(PlayerMenusContext);
  return (
    <InDebugDrawer>
      {ways === undefined ? null : <PlayerDebugToolsOf ways={ways} />}
      <LinkDebugTools />
    </InDebugDrawer>
  );
}

/** Play the original, or, while it waits for the window to be large enough, what it waits for. */
function OriginalOrItsWait(props: {
  readonly onChosen: () => void;
  readonly waitsAtHeight: number | undefined;
}): JSX.Element {
  return props.waitsAtHeight === undefined ? (
    <PlayOriginal onChosen={props.onChosen} />
  ) : (
    <OriginalWaits height={props.waitsAtHeight} />
  );
}

/** The player's debug tools of the page's ways. */
function PlayerDebugToolsOf(props: { readonly ways: PlayerMenusWays }): JSX.Element {
  const { t } = useTranslation();
  const { ways } = props;
  const isOffered = useIsWithinCap(ways.fileBitRateKbps ?? 0);
  const onOriginal = isOffered ? ways.onOriginalChosen : undefined;
  return (
    <section className="player-debug" aria-label={t("play.debugHeading")}>
      <HowItPlays playback={ways.playback} />
      {ways.isOnTheOriginal === true ? <OriginalMovedTo /> : null}
      {onOriginal === undefined ? null : (
        <OriginalOrItsWait onChosen={onOriginal} waitsAtHeight={ways.originalWaitsAtHeight} />
      )}
      {ways.onBare === undefined ? null : (
        <button type="button" onClick={ways.onBare}>
          {t("play.bare.open")}
        </button>
      )}
    </section>
  );
}

/**
 * ⚙'s For testers: the player's notes and tools for testing (for-testers.tsx), in a dialog of its
 * own, as Find subtitles is, so ⚙ stays short and they read at full width.
 */
function ForTestersDialog(props: { readonly onClose: () => void }): JSX.Element {
  const { t } = useTranslation();
  return (
    <ModalDialog
      label={t("play.forTesters.heading")}
      onClose={props.onClose}
      footer={<DialogClose onClose={props.onClose} />}
    >
      <ForTestersShown />
    </ModalDialog>
  );
}

/** The ways a report is made by, none where the page offers no Report a problem. */
function reportedWaysOf(ways: PlayerMenusWays | undefined): PlayerMenusWays | undefined {
  return ways?.isReportOffered === false ? undefined : ways;
}
