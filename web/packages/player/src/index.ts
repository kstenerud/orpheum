// SPDX-License-Identifier: MPL-2.0

/**
 * The public entry point of the Orpheum player: the only module other packages and apps import
 * from this package (`exports` in package.json forbids deeper paths).
 *
 * The player wraps hls.js and JASSUB, the subtitle layer (plans/cut-a.md §3); it holds the gain
 * after the volume that levels a film's loudness (D226 §4), and the reporting of play state
 * (D217 §7).
 */

export { hlsErrorFailure, mediaErrorFailure, playbackFailures } from "./failure.ts";
export type { PlaybackFailed, PlaybackFailure } from "./failure.ts";
export { codecsOf, diagnosisOf, startStepsOf } from "./diagnosis.ts";
export { steadinessNoter, steadinessOf } from "./steadiness.ts";
export { linkSpreadOf, takeLinkNotes } from "./link-estimate.ts";
export type { PlaybackDiagnosis, StartSteps } from "./diagnosis.ts";
export {
  gainAfterVolume,
  ownFileGainAfterVolume,
  newAudioContext,
  soundOffset,
  soundRouteOf,
} from "./gain.ts";
export type { Gain, SoundOffset, SoundRoute } from "./gain.ts";
export {
  canSetVolume,
  heardVolumeOf,
  isWebAudioLate,
  longestSoundOffsetMs,
  setHeardVolume,
  webAudioLateAboveMs,
} from "./heard-volume.ts";
export type { SoundLatencyMemory } from "./heard-volume.ts";
export { chooseFilmChannel, filmChannelOf, hearFilmChannel } from "./film-channel.ts";
export type { FilmChannel } from "./film-channel.ts";
export { canMoveSoundEarlier, moveSoundEarlier, soundEarlierMsOf } from "./audio-shift.ts";
export { hlsSupport, hlsMethod, playHls, playNative } from "./hls.ts";
export type {
  ChooseAudio,
  HlsSupport,
  HlsMethod,
  HlsPlayback,
  NativeTarget,
  SoundChoiceCause,
} from "./hls.ts";
export {
  chooseSoundInPlace,
  ladderAudioRenditionIndex,
  ladderStartingAudio,
  playTrackChosen,
  soundChoiceCause,
} from "./ladder-sound.ts";
export type { DecidedTracks, PlayingSound, SwitchesSound } from "./ladder-sound.ts";
export { ownAudioTracksOf, switchOwnTrack } from "./own-tracks.ts";
export type { OwnAudioTrack, OwnAudioTracks } from "./own-tracks.ts";
export { shapeChunkLoads } from "./link-shaping.ts";
export type { LinkShaping } from "./link-shaping.ts";
export { playChunked, playerFoundUnplayableEvent, unplayableOf } from "./chunked.ts";
export { offeredRungsOf, playerOfferedRungsEvent, tellOfferedRungs } from "./offered-rungs.ts";
export { LinkOutages, pageLinkOutages, type Outage } from "./link-outage.ts";
export {
  ownSoundGivenUpOf,
  playerOwnSoundGivenUpEvent,
  playerSkippedEvent,
  skippedStretchOf,
  skipsAtMostMs,
  type OwnSoundGivenUp,
  type SkippedStretch,
} from "./skip-unmade.ts";
export type { ChunkedPlayback, PlayedLevel, UnplayableQuality } from "./chunked.ts";
export type { LinkWait, LinkWaitWatch } from "./link-wait.ts";
export { meterBufferGrowth } from "./link.ts";
export type { LinkMeter, MeteredMedia } from "./link.ts";
export {
  PlayReporter,
  ReportRefused,
  pictureFreezesSentAtMost,
  reportEveryMs,
  seekTo,
} from "./report.ts";
export {
  canWatchPictureFreezes,
  chunksAtFreezeOf,
  pictureFreezeAtLeastMs,
  startupDeviceOf,
  watchPictureFreezes,
} from "./picture-freeze.ts";
export type {
  ChunksAtFreeze,
  FreezeWatchOptions,
  FreezeWatchedVideo,
  PresentedFrame,
} from "./picture-freeze.ts";
export {
  eventContextOf,
  mediaSessionActionLastsMs,
  skippedByOf,
  watchMediaSession,
} from "./event-context.ts";
export type { ActionSession, ContextPage, MediaSessionAction, SkippedBy } from "./event-context.ts";
export type {
  PlayEvent,
  PlayEventContext,
  PlayEventKind,
  PlayReport,
  PlayPictureFreeze,
  PlaySpan,
  PlayStandstill,
  SendOptions,
  PlayUnplayable,
} from "./report.ts";
export { stallAfterMs, watchStalls } from "./stalls.ts";
export { standsStillReportAfterMs, watchStandingStill } from "./standstill.ts";
export { framesShownOf } from "./frames.ts";
export type { FramesShown } from "./frames.ts";
export type { Standstill, StandingMedia } from "./standstill.ts";
export type { Stall, WatchedMedia } from "./stalls.ts";
export { nextCap, stepUpBufferMs, stepUpHeadroom } from "./step-up.ts";
export type { StepUpState } from "./step-up.ts";
export { drawSubtitles, jassubTimeOffset } from "./subtitles.ts";
export { drawPageCaption } from "./page-caption.ts";
export type { PageCaption } from "./page-caption.ts";
export type { SubtitleLayer, SubtitleStyle } from "./subtitles.ts";
export type { CaptionSource } from "./fullscreen-captions.ts";
export { keepScreenAwake } from "./wake.ts";
export { hasControlsBeyondThePage, isHandheld, pauseWhenHidden } from "./hidden.ts";
export {
  airPlayOffSettlesMs,
  followAirPlay,
  isAirPlayOffered,
  isOnWirelessTarget,
  offerAirPlayAlternative,
  reloadOnAirPlay,
  showAirPlayPicker,
} from "./airplay.ts";
export type { AirPlayFollowed, WirelessTargeted } from "./airplay.ts";
export type { HandheldSigns, HiddenPage, PausedFilm } from "./hidden.ts";
export type { AwakeMedia, AwakePage, ScreenLock, ScreenLocks } from "./wake.ts";

/** The npm name of this package, exported so the workspace wiring has something to resolve. */
export const playerPackageName = "@orpheum/player";
export { askStartAhead } from "./start-asks.ts";
export { startPlayReports, tellUnplayable } from "./play-reports.ts";
export type { PlayReports, ReportedPlayback } from "./play-reports.ts";
export {
  hasMedia,
  keepMediaActionsOf,
  positionMs,
  reportVideoEvents,
  startStepFields,
} from "./play-video-events.ts";
export type {
  EventContexts,
  PathMovesHeard,
  ReportContexts,
  SeekAsked,
  SeekTimer,
  StartTimes,
  StartupContexts,
  VideoEventReporting,
  VideoEventsOf,
} from "./play-video-events.ts";
export { deliveryOf, openPlaybackSession, PlaybackSession } from "./playback-session.ts";
export type {
  AskedFrom,
  Attachment,
  PlaybackRules,
  PlaybackSessionOptions,
  DecisionTimes,
  PlaybackState,
  SessionAsk,
  StartingOptions,
  ViewsPlayback,
  ViewsPlayer,
} from "./playback-session-parts.ts";
export { LoadFailedAsks, loadFailedAsksAtMost } from "./load-failed-asks.ts";
export { watchPersonsPause, whenCopyGivenUp, type CopyGivenUpCause } from "./persons-pause.ts";
export { PlayerSeen } from "./player-seen.ts";
export type {
  AskedAgain,
  OwnAskAdded,
  OwnAskCause,
  OwnAskExtras,
  PlaybackAsk,
} from "./playback-ask.ts";
