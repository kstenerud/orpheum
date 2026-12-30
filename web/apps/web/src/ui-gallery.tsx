// SPDX-License-Identifier: MPL-2.0

import { PlayUpwardContext } from "./play-upward.ts";
import { SessionVoiceContext } from "./session-voice.ts";
import "./ui-gallery.css";
import "./app-shell.css";
import "./poster.css";

import "./gallery-words.ts";

import { startingTuning } from "@orpheum/sdk/together";
import type { TogetherVoice } from "@orpheum/sdk/together-voice";
import type { VoicePartner } from "@orpheum/sdk/together-voice-call";
import { useRef, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmButton } from "./confirm-button.tsx";
import { IconButton } from "./icon-button.tsx";
import {
  AboutIcon,
  AboutPlaceIcon,
  AccountIcon,
  CastIcon,
  ChevronDownIcon,
  Clapperboard,
  EdgeStepIcon,
  ExpandIcon,
  EyeIcon,
  FilmsIcon,
  FolderIcon,
  FilmStripIcon,
  FindDevicesIcon,
  GearIcon,
  AirPlayIcon,
  GoogleCastIcon,
  HomeIcon,
  LibrariesIcon,
  MachineIcon,
  ServerIcon,
  MenuIcon,
  MicrophoneIcon,
  MoreIcon,
  PosterClock,
  ResetIcon,
  RowArrowIcon,
  OtherVideosIcon,
  SearchIcon,
  SeriesIcon,
  SignOutIcon,
  SortArrowIcon,
  SortIcon,
  StepIcon,
  ThisDeviceIcon,
  TickIcon,
  StillReadingIcon,
  TogetherIcon,
  UsageLineIcon,
  UncertainMatchIcon,
  VideoFileIcon,
  WaitingIcon,
  WarningIcon,
  WatchedIcon,
  WeakSignalIcon,
} from "./icons.tsx";
import { FilmWaitsLook } from "./film-waits.tsx";
import { linkWaitBarAfterMs, linkWaitShare } from "./link-wait-bar.ts";
import { Button } from "./button.tsx";
import { Card } from "./card.tsx";
import { Cluster, Stack } from "./layout.tsx";
import { RecordRow } from "./record-row.tsx";
import { ListBox, ListNote, ListOption } from "./list-box.tsx";
import { OverlayParts } from "./ui-gallery-overlays.tsx";
import type { PlayerSource } from "./playback-target.ts";
import { PlayerControls } from "./player-controls.tsx";
import { OverlayRows } from "./player-overlay.tsx";
import { PopoverButton } from "./popover.tsx";
import {
  AudioIcon,
  BackIcon,
  CloseIcon,
  ConnectionIcon,
  EndCastIcon,
  FullScreenIcon,
  LeaveFullScreenIcon,
  SettingsIcon,
  MutedIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
  SeekBackIcon,
  SeekForwardIcon,
  SoundIcon,
  SubtitlesIcon,
  VolumeDownIcon,
  VolumeUpIcon,
} from "./player-icons.tsx";
import { RouteChooser } from "./route-chooser.tsx";
import { StatusNotes, StatusTray, type CueSubject } from "./status-cues.tsx";
import { GalleryFileBrowser } from "./ui-gallery-files.tsx";
import { GalleryFilePicker } from "./ui-gallery-picker.tsx";
import { GalleryFolderStates } from "./ui-gallery-folders.tsx";
import { GalleryNetwork } from "./ui-gallery-network.tsx";
import { GallerySettings } from "./ui-gallery-settings.tsx";
import { GalleryBackups } from "./ui-gallery-backups.tsx";
import { Stepper } from "./stepper.tsx";
import { Timeline } from "./timeline.tsx";
import { GalleryLayoutParts } from "./ui-gallery-layout.tsx";
import { GalleryPeople } from "./ui-gallery-people.tsx";
import { GallerySessionParts } from "./ui-gallery-session-parts.tsx";
import { FormParts } from "./ui-gallery-forms.tsx";
import { useGallerySession } from "./ui-gallery-session.ts";
import type { Upward } from "./upward.ts";
import type { VoiceInUse } from "./use-voice.ts";
import { ForTestersContext } from "./for-testers.tsx";
import { usePanel } from "./for-testers-panel.ts";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

/** The poster tones the cues are shown over: a pale poster, a mid one, a dark one and a busy one. */
const tones = ["light", "medium", "dark", "busy"] as const;

/** Each tone's poster class, written out whole, so a search for a stylesheet's class finds it. */
const toneClass: Readonly<Record<(typeof tones)[number], string>> = {
  light: "ui-gallery__poster--light",
  medium: "ui-gallery__poster--medium",
  dark: "ui-gallery__poster--dark",
  busy: "ui-gallery__poster--busy",
};

/** One way a title can be, by the cues it shows, each with its name's key. */
const states: readonly { readonly key: string; readonly subject: CueSubject }[] = [
  { key: "gallery.plain", subject: {} },
  { key: "gallery.cannotPlay", subject: { unavailable: { reason: "nodeAway", nodeName: "nas" } } },
  { key: "gallery.guessed", subject: { isGuessed: true } },
  {
    key: "gallery.stillReading",
    subject: { unavailable: { reason: "stillReading", nodeName: "nas" } },
  },
  {
    key: "gallery.cannotPlayAndGuessed",
    subject: {
      unavailable: { reason: "rootMissing", nodeName: "nas", path: "/media" },
      isGuessed: true,
    },
  },
  {
    key: "gallery.stillReadingAndGuessed",
    subject: { unavailable: { reason: "stillReading", nodeName: "nas" }, isGuessed: true },
  },
  { key: "gallery.watched", subject: { isWatched: true } },
  { key: "gallery.guessedAndWatched", subject: { isGuessed: true, isWatched: true } },
];

/**
 * The client's own parts, drawn with made-up data, to see how they look before a library has them
 * (the owner, 2026-10-17: "a demo page … that shows the UI elements"): each status cue over posters pale, mid, dark and busy, the notes a
 * page says them with, the icons alone, the buttons, the pop-ups and layouts the widgets are built
 * from (D408) and the player's widgets (D369 §1). It reads nothing from the server; the menu
 * leads to it while the admin has the pages for development on, and its address is /ui-gallery.
 */
export function UiGallery(): JSX.Element {
  const { t } = useTranslation();
  return (
    <article className="ui-gallery">
      <h1>{t("gallery.heading")}</h1>
      <p>{t("gallery.what")}</p>
      {tones.map((tone) => (
        <PostersOfTone key={tone} tone={tone} />
      ))}
      <section aria-labelledby="gallery-notes">
        <h2 id="gallery-notes">{t("gallery.notes")}</h2>
        {states.slice(1).map((state) => (
          <div key={state.key} className="ui-gallery__notes">
            <h3>{t(state.key)}</h3>
            <StatusNotes subject={state.subject} />
          </div>
        ))}
      </section>
      <IconsAndButtons />
      <FormParts />
      <PopUpsAndLayouts />
      <GalleryLayoutParts />
      <GalleryFileBrowser />
      <GalleryFilePicker />
      <GalleryFolderStates />
      <GallerySettings />
      <GalleryBackups />
      <OverlayParts />
      <GalleryPeople />
      <GallerySessionParts />
      <GalleryNetwork />
      <PlayerWidgets />
    </article>
  );
}

/** Every state's cues over posters of one tone. */
function PostersOfTone(props: { readonly tone: (typeof tones)[number] }): JSX.Element {
  const { t } = useTranslation();
  const { tone } = props;
  return (
    <section aria-labelledby={`gallery-${tone}`}>
      <h2 id={`gallery-${tone}`}>{t(`gallery.tone.${tone}`)}</h2>
      <ul className="poster-grid">
        {states.map((state) => (
          <li key={state.key} className="poster-card">
            <span className="poster-card__link">
              <span className="poster-card__art">
                <span
                  className={`poster ui-gallery__poster ${toneClass[tone]}`}
                  aria-hidden="true"
                />
              </span>
              <span className="poster-card__name">{t(state.key)}</span>
            </span>
            <StatusTray subject={state.subject} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The icons alone, every one the app draws, and the buttons. */
function IconsAndButtons(): JSX.Element {
  return (
    <>
      <Icons />
      <Buttons />
    </>
  );
}

/** The player's icons (player-icons.tsx). */
function PlayerIcons(): JSX.Element {
  return (
    <p className="ui-gallery__icons">
      <PlayIcon />
      <PauseIcon />
      <SeekBackIcon />
      <SeekForwardIcon />
      <SoundIcon />
      <MutedIcon />
      <VolumeDownIcon />
      <VolumeUpIcon />
      <FullScreenIcon />
      <LeaveFullScreenIcon />
      <EndCastIcon />
      <CloseIcon />
      <PreviousIcon />
      <NextIcon />
      <SubtitlesIcon />
      <AudioIcon />
      <SettingsIcon />
      <BackIcon />
      <ConnectionIcon className="how-it-plays__icon" />
    </p>
  );
}

/** The icons alone, every one the app draws: icons.tsx's whole set, and the player's. */
function Icons(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-icons">
      <h2 id="gallery-icons">{t("gallery.icons")}</h2>
      <p className="ui-gallery__icons">
        <WarningIcon />
        <UncertainMatchIcon isRinged={true} />
        <UncertainMatchIcon isRinged={false} />
        <StillReadingIcon isRinged={true} />
        <StillReadingIcon isRinged={false} />
        <WaitingIcon />
        <WatchedIcon />
      </p>
      <p className="ui-gallery__icons">
        <MenuIcon />
        <ExpandIcon direction="on" />
        <ExpandIcon direction="back" />
        <TogetherIcon />
        <CastIcon />
        <MicrophoneIcon isOn={true} />
        <MicrophoneIcon isOn={false} />
        <AboutIcon />
        <ResetIcon />
        <EyeIcon isCrossed={false} />
        <EyeIcon isCrossed />
        <ChevronDownIcon />
        <span className="ui-gallery__blank-mark">
          <Clapperboard />
        </span>
      </p>
      <p className="ui-gallery__icons">
        <MachineIcon />
        <FolderIcon />
        <VideoFileIcon />
        <EdgeStepIcon direction="up" />
        <UsageLineIcon className="sign-icon" width={24} height={24} points="2,18 8,12 14,15 22,4" />
      </p>
      <PlacesAndToolsIcons />
      <PlayerIcons />
    </section>
  );
}

/**
 * The icons of the navigation's places, a listing's tools, a row's arrows, a stepper's signs,
 * Cast's menu, a person's poor connection and a poster.
 */
function PlacesAndToolsIcons(): JSX.Element {
  return (
    <p className="ui-gallery__icons">
      <FilmsIcon className="app-shell__place-glyph" />
      <SeriesIcon className="app-shell__place-glyph" />
      <OtherVideosIcon className="app-shell__place-glyph" />
      <LibrariesIcon className="app-shell__place-glyph" />
      <HomeIcon />
      <ServerIcon />
      <AccountIcon />
      <ThisDeviceIcon />
      <AboutPlaceIcon />
      <SignOutIcon />
      <MoreIcon />
      <GearIcon />
      <SortIcon />
      <SortArrowIcon isAscending={true} />
      <SortArrowIcon isAscending={false} />
      <span className="icon-button">
        <RowArrowIcon direction="back" />
      </span>
      <span className="icon-button">
        <RowArrowIcon direction="on" />
      </span>
      <span className="icon-button">
        <StepIcon direction="less" />
      </span>
      <span className="icon-button">
        <StepIcon direction="more" />
        <TickIcon />
      </span>
      <GoogleCastIcon />
      <AirPlayIcon />
      <FindDevicesIcon />
      <SearchIcon />
      <FilmStripIcon />
      <WeakSignalIcon />
      <span className="ui-gallery__blank-mark">
        <PosterClock />
      </span>
    </p>
  );
}

/**
 * The buttons: plain, disabled, each variant of a Button, one that asks first, and a chooser; and a
 * stepper.
 */
function Buttons(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-buttons">
      <h2 id="gallery-buttons">{t("gallery.buttons")}</h2>
      <Cluster element="p" space="3">
        <button type="button">{t("gallery.button")}</button>
        <button type="button" disabled>
          {t("gallery.buttonDisabled")}
        </button>
      </Cluster>
      <Cluster element="p" space="3">
        <Button variant="main">{t("gallery.buttonMain")}</Button>
        <Button variant="quiet">{t("gallery.buttonQuiet")}</Button>
      </Cluster>
      <ConfirmButton
        label={t("gallery.confirm")}
        question={t("gallery.confirmQuestion")}
        consequence={t("gallery.confirmConsequence")}
        confirmLabel={t("gallery.confirmYes")}
        onConfirm={() => undefined}
      />
      <RouteChooser
        fieldLabel={t("gallery.chooser")}
        current={t("gallery.chooserCurrent")}
        options={[
          {
            key: "gallery",
            label: t("gallery.chooserCurrent"),
            to: { screen: "ui-gallery" },
            isCurrent: true,
          },
        ]}
        isAView
      />
      <GalleryStepper />
    </section>
  );
}

/** How far the gallery's stepper goes either way, and each of its steps, in ms. */
const galleryStepperMs = { bound: 500, step: 50 } as const;

/**
 * A stepper (stepper.tsx), working: typed, or stepped by − and +, from -500 to 500 ms, its caption
 * saying where it stands, as the player's sound timing is.
 */
function GalleryStepper(): JSX.Element {
  const { t } = useTranslation();
  const [ms, setMs] = useState(0);
  const { bound, step } = galleryStepperMs;
  return (
    <Stepper
      label={t("gallery.stepper")}
      fieldLabel={t("gallery.stepperField")}
      valueText={t("gallery.stepperWords", { ms })}
      value={ms}
      min={-bound}
      max={bound}
      step={step}
      unit={t("gallery.stepperUnit")}
      stepDownLabel={t("gallery.stepperDown", { ms: step })}
      stepUpLabel={t("gallery.stepperUp", { ms: step })}
      onChange={setMs}
    />
  );
}

/**
 * The parts the widgets are built from (D408): a pop-up at its button holding a list that opens on
 * its current choice, with a line that only informs and wraps (§7), the layout primitives,
 * `Stack` and `Cluster`, each laying out three buttons, and the records' parts.
 */
function PopUpsAndLayouts(): JSX.Element {
  const { t } = useTranslation();
  const choices = ["gallery.choiceOne", "gallery.choiceTwo", "gallery.choiceThree"];
  return (
    <section aria-labelledby="gallery-pop-ups">
      <h2 id="gallery-pop-ups">{t("gallery.popUps")}</h2>
      <PopoverButton
        label={t("gallery.popUp")}
        opener={t("gallery.popUp")}
        openerClassName="ui-gallery__opener"
        openerNaming={{}}
        isFromItsTop={false}
      >
        <ListBox isFromItsTop={false}>
          <ListNote>{t("gallery.popUpNote")}</ListNote>
          {choices.map((choice, index) => (
            <ListOption key={choice} isCurrent={index === 1} onChoose={() => undefined}>
              {t(choice)}
            </ListOption>
          ))}
        </ListBox>
      </PopoverButton>
      <h3>{t("gallery.stack")}</h3>
      <Stack space="2">
        {choices.map((choice) => (
          <button key={choice} type="button">
            {t(choice)}
          </button>
        ))}
      </Stack>
      <h3>{t("gallery.cluster")}</h3>
      <Cluster space="3">
        {choices.map((choice) => (
          <button key={choice} type="button">
            {t(choice)}
          </button>
        ))}
      </Cluster>
      <Records />
    </section>
  );
}

/** The records' parts (D895): a `Card` of each padding and a `RecordRow` of each look. */
function Records(): JSX.Element {
  const { t } = useTranslation();
  return (
    <>
      <h3>{t("gallery.cards")}</h3>
      <Stack space="2">
        <Card padding="compact">{t("gallery.cardCompact")}</Card>
        <Card padding="normal">{t("gallery.cardNormal")}</Card>
        <Card padding="roomy">{t("gallery.cardRoomy")}</Card>
      </Stack>
      <h3>{t("gallery.recordRows")}</h3>
      <ul className="ui-gallery__rows">
        <RecordRow
          look="card"
          align="baseline"
          title={<strong>{t("gallery.recordRowTitle")}</strong>}
        >
          <span>{t("gallery.recordRowDetail")}</span>
        </RecordRow>
        <RecordRow
          look="plain"
          align="center"
          title={<span>{t("gallery.recordRowTitle")}</span>}
          actions={<button type="button">{t("gallery.recordRowAction")}</button>}
        >
          <span>{t("gallery.recordRowDetail")}</span>
        </RecordRow>
      </ul>
    </>
  );
}

/**
 * A film standing at 24:26 of 1:42:05, playing, for the player's widgets to show: it plays nothing
 * and moves nowhere.
 */
const galleryFilm: PlayerSource = {
  positionMs: 1_466_000,
  durationMs: 6_125_000,
  isPaused: false,
  isReady: true,
  playOrPause: () => undefined,
  seekTo: () => undefined,
  sound: {
    volume: 0.7,
    isMuted: false,
    canSetVolume: true,
    setVolume: () => undefined,
    setMuted: () => undefined,
  },
};

/**
 * The player's widgets (D369 §1), drawn by the components themselves: an icon button on the page
 * and over a film, a timeline, and the player's bar as a computer shows it over a film and as a
 * cast's remote shows it on its page.
 */
function PlayerWidgets(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-player">
      <h2 id="gallery-player">{t("gallery.player")}</h2>
      <Cluster element="p" space="3">
        <IconButton
          label={t("gallery.iconButton")}
          icon={<CloseIcon />}
          onClick={() => undefined}
        />
        <span className="ui-gallery__film ui-gallery__film--strip">
          <IconButton
            label={t("gallery.iconButtonOverVideo")}
            icon={<PlayIcon />}
            isOverVideo
            onClick={() => undefined}
          />
        </span>
      </Cluster>
      <h3>{t("gallery.timeline")}</h3>
      <Timeline
        label={t("gallery.timeline")}
        positionMs={galleryFilm.positionMs}
        durationMs={galleryFilm.durationMs}
        onSeek={() => undefined}
      />
      <h3>{t("gallery.overlayRows")}</h3>
      <p>{t("gallery.overlayPopUps")}</p>
      <GalleryOverlayRows />
      <h3>{t("gallery.barOverFilm")}</h3>
      <div className="ui-gallery__film">
        <div className="ui-gallery__bar">
          <PlayerControls
            source={galleryFilm}
            controls={["play", "fullScreen"]}
            hasMuteAndVolume
            hasTimeline
            isOverVideo
          />
        </div>
      </div>
      <h3>{t("gallery.barRemote")}</h3>
      <PlayerControls
        source={galleryFilm}
        controls={["play", "seekBack", "seekForward"]}
        hasTimeline
      />
      <FilmWaitingLooks />
    </section>
  );
}

/** How much of what a start needs has come, for the gallery's spinner to show: none is a wait the server holds. */
const linkArrivedSamples = ["none", 0, 5, 25, 40, 75, 95, 100] as const;

/**
 * A film waiting for data, drawn by the player's own spinner (FilmWaitsLook, film-waits.tsx) on a
 * film's ground, once the owner settled its look (2026-11-17: the gallery shows mock-ups while a
 * design is worked on, and the real thing once it is final). The ring, or the hourglass where this
 * device asks for less motion, as the player shows it; and under it the bar, filled as linkWaitShare
 * fills it for how much has come, chosen among a few, its 3 s since the heads already past; none
 * while the server holds the wait, nor once all has come.
 */
function FilmWaitingLooks(): JSX.Element {
  const { t } = useTranslation();
  const [arrived, setArrived] = useState<(typeof linkArrivedSamples)[number]>(40);
  const share =
    arrived === "none"
      ? undefined
      : linkWaitShare({
          arrivedBytes: arrived,
          neededBytes: 100,
          linksForMs: linkWaitBarAfterMs,
        });
  return (
    <>
      <h3>{t("gallery.waiting")}</h3>
      <p>{t("gallery.waitingLead")}</p>
      <Cluster space="3">
        <span>{t("gallery.waitingArrived")}</span>
        {linkArrivedSamples.map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={each === arrived}
            onClick={() => {
              setArrived(each);
            }}
          >
            {each === "none" ? t("gallery.waitingByServer") : `${String(each)}%`}
          </button>
        ))}
      </Cluster>
      <div className="ui-gallery__film">
        <span className="film-waits">
          <FilmWaitsLook share={share} />
        </span>
      </div>
    </>
  );
}

/**
 * The film's tracks the gallery's overlay chooses among: two sound tracks and two subtitle tracks,
 * so Subtitles and Sound track each draw their pop-up; it chooses nothing.
 */
const galleryTracks: PlayerTracks = {
  subtitles: {
    tracks: [
      {
        streamId: 5,
        language: "en",
        isDefault: false,
        isForced: false,
        isHearingImpaired: false,
        assUrl: "",
        vttUrl: "",
      },
      {
        streamId: 7,
        language: "fr",
        isDefault: false,
        isForced: false,
        isHearingImpaired: false,
        assUrl: "",
        vttUrl: "",
      },
    ],
    chosenTrackKey: undefined,
    choose: () => undefined,
    offsetMs: 0,
    shiftOffset: () => undefined,
    style: "automatic",
    chooseStyle: () => undefined,
    failure: undefined,
  },
  audio: {
    tracks: [
      { streamId: 80, audioTrackIndex: 0, language: "en", kind: "plain" },
      { streamId: 81, audioTrackIndex: 1, language: "en", kind: "commentary" },
    ],
    chosenStreamId: 80,
    choose: () => undefined,
    problem: undefined,
  },
  level: { levelling: { isMeasured: true, gainDb: -2 }, carriedGainDb: 0 },
  boost: undefined,
};

/** The page above the gallery's film, for the overlay's Up: the gallery itself. */
const galleryUpward: Upward = {
  crumbs: [{ label: "UI gallery", to: { screen: "ui-gallery" }, isIt: () => true }],
  here: "",
};

/**
 * The player's full-screen overlay's three rows (D407 §1), the real ones (OverlayRows), all shown,
 * over a film's ground, as a computer draws them: its Up, the end time, the scrub bar and the buttons
 * with 🔊, Subtitles, Sound track and ⚙, each opening its own pop-up. The overlay's showing, hiding
 * and presses are PlayerOverlay's, not drawn here.
 */
/** The others in the gallery's Watch Together session, two of whose names start alike (D440 §2). */
const galleryPartners: readonly VoicePartner[] = [
  { deviceId: 11, memberId: 2, name: "Gran", state: "connected" },
  { deviceId: 12, memberId: 3, name: "Gail", state: "connected" },
  { deviceId: 13, memberId: 4, name: "Dan", state: "connected" },
];

/**
 * A Watch Together session's voice for the gallery's overlay: its people, whose voices its 🔊 row's
 * Voices ↔ Film slider scales here alone (D768 §5), heard by no one; voice off, so Talk shows where the device has a microphone.
 */
function useGalleryVoice(): VoiceInUse {
  const [partnerGains, setPartnerGains] = useState<Readonly<Record<number, number>>>({});
  const credential = useGallerySession();
  const snapshot = {
    status: "off" as const,
    failure: undefined,
    isHearing: true,
    isMuted: false,
    partnerGains,
    isConnected: true,
    partners: galleryPartners,
    tuning: startingTuning,
  };
  const nothing = (): void => undefined;
  const voice: TogetherVoice = {
    snapshot: () => snapshot,
    subscribe: () => nothing,
    hear: nothing,
    start: () => Promise.resolve(),
    stop: nothing,
    leave: nothing,
    setMuted: nothing,
    setPartnerGain: (memberId, gain) => {
      setPartnerGains((gains) => ({ ...gains, [memberId]: gain }));
    },
    readMicrophoneLevel: () => 0,
    readHeardLevels: () => Promise.resolve(new Map()),
    readUnheard: () => Promise.resolve(new Set()),
  };
  return {
    credential,
    voice,
    snapshot,
    tap: { isWaiting: false, play: nothing },
  };
}

function GalleryOverlayRows(): JSX.Element {
  const voice = useGalleryVoice();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const playRef = useRef<HTMLDivElement | null>(null);
  const scrubRef = useRef<HTMLInputElement | null>(null);
  const buttonsRef = useRef<HTMLDivElement | null>(null);
  const areaRef = useRef<HTMLDivElement | null>(null);
  // A film of one's own offers For testers in ⚙, as the Play page does, so ⚙ is drawn (D754 §7).
  const testers = usePanel("for-testers");
  return (
    <SessionVoiceContext value={voice}>
      <ForTestersContext value={testers}>
        <PlayUpwardContext value={galleryUpward}>
          <PlayerTracksContext value={galleryTracks}>
            <div className="ui-gallery__film">
              <div className="player-overlay" data-shown="full">
                <OverlayRows
                  source={{
                    ...galleryFilm,
                    kind: "here",
                    reportedPositionMs: galleryFilm.positionMs,
                    choices: { kind: "here", videoRef },
                  }}
                  isTv={false}
                  refs={{ playRef, scrubRef, buttonsRef, videoRef }}
                  convenience={{
                    film: { videoRef, readLinkKbps: () => undefined, failure: undefined },
                    offer: undefined,
                    hasOffer: false,
                    isOverlayFull: true,
                    onOffered: () => undefined,
                    areaRef,
                  }}
                  moves={undefined}
                  onMenuOpenChange={() => undefined}
                />
              </div>
            </div>
          </PlayerTracksContext>
        </PlayUpwardContext>
      </ForTestersContext>
    </SessionVoiceContext>
  );
}
