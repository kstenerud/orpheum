// SPDX-License-Identifier: MPL-2.0

/**
 * The public entry point of the Orpheum SDK: the only module other packages and apps import
 * from this package (`exports` in package.json forbids deeper paths).
 *
 * The SDK is React-free. It holds the generated API types and client, the playable-formats probe
 * (what this browser can play), the wait for a file the server is still making (whenReady,
 * textWhenReady), the reading of refusals, and the Watch Together client: the session socket's
 * connection and a player following its group (plans/cut-a.md §3, §5).
 */

export { apiPrefix, artPathPrefix, artUrl, createApi, trickplayPathPrefix } from "./client.ts";
export { readScrubPictures } from "./trickplay.ts";
export type { ScrubPictures, ScrubSheet } from "./trickplay.ts";
export type { Api, ApiOptions, ArtSize } from "./client.ts";
export type { components, operations, paths } from "./gen/api.ts";
export { allPages, pageLimitMax } from "./pages.ts";
export { castPlaysNothing } from "./cast-plays-nothing.ts";
export type { CastRequestCarries } from "./cast-plays-nothing.ts";
export { creditsStartOf, isNearItsEnd, upNextLeadMs } from "./up-next-lead.ts";
export type { Ending } from "./up-next-lead.ts";
export { NextWarmUp, playOnWarmUp, warmUpKeptMs } from "./warm-up.ts";
export type { WarmedDecision, WarmUp, WarmUpAskedAgain } from "./warm-up.ts";
export { isPlayableNext, noOfferChoice, offerState, type OfferChoice } from "./up-next-offer.ts";
export { englishPlaceWords, groupName, orderingAired, placeCode } from "./episode-place.ts";
export type { OrderingPlace, PlaceWords } from "./episode-place.ts";
export {
  englishSubtitleTrackWords,
  languageName,
  startingSubtitleKey,
  subtitleTrackKey,
  subtitleTrackLabel,
} from "./subtitle-track.ts";
export type { SubtitleTrackWords } from "./subtitle-track.ts";
export type { ListPage, PageQuery } from "./pages.ts";
export { playableFormatsFrom } from "./playable-formats.ts";
export { canFollowAGroup } from "./follow-support.ts";
export type { GlobalOf } from "./runtime-global.ts";
export type { MediaElement, MediaRanges } from "./media-element.ts";
export { megabitsPerSecond, timeLoad } from "./throughput.ts";
export type { LoadTiming } from "./throughput.ts";
export { browserFetch, textWhenReady, whenReady } from "./ready.ts";
export { chunkMade } from "./chunk-made.ts";
export type { ChunkMade, ChunkMadeAsking } from "./chunk-made.ts";
export { charactersIn, firstCharacters, lastCharacters } from "./characters.ts";
export { waitMs } from "./wait-ms.ts";
export { discoveryWaitMs, refusedClientVersions } from "./client-floor.ts";
export {
  connectRtc,
  isSecureUnfinished,
  isTurnedAway,
  RtcUnconnected,
  TurnedAway,
} from "./rtc-connect.ts";
export {
  connectThrough,
  provingOf,
  relayCredentialsOf,
  signallerOf,
  targetOfGuestGrant,
  targetOfSession,
} from "./core-target.ts";
export type { HeldGuestGrant, HeldSession, KeptCore, Target } from "./core-target.ts";
export { isUnreached, reaching, unreachedRetryMs } from "./rtc-reopen.ts";
export { RtcTransport } from "./rtc-transport.ts";
export { SwitchableFetch, type FetchRequest } from "./switchable-fetch.ts";
export { ChannelClosedError, SilentRequestError } from "./rtc-request.ts";
export {
  directFetch,
  directPathWaitMs,
  endingOf,
  firstDirectPath,
  notWaitedFor,
  opensItsAPIToThisPage,
  type DirectEnding,
  type DirectOutcome,
} from "./direct-path.ts";
export { askCompat, compatAnswerOf, compatPath, compatQueryOf, compatVersion } from "./compat.ts";
export { readFirstRead } from "./first-read.ts";
export type { FirstRead, FirstReadOutcome, FirstScreen, PlaysElsewhere } from "./first-read.ts";
export type {
  CompatAnswered,
  CompatAsking,
  CompatNotAsked,
  CompatQuestion,
  CompatRange,
  CompatResult,
  CompatRole,
  CompatSpeaks,
  CompatVerdict,
} from "./compat.ts";
export { ipv6ProbeFastMs, probeIpv6 } from "./ipv6-probe.ts";
export { isNetworkFailure, namingFailures, PathKeeper } from "./path-keeper.ts";
export type { PathWays } from "./path-keeper.ts";
export {
  isRealm,
  masterRealm,
  realmAsk,
  realmKey,
  realmName,
  realmPerson,
  realmSignIn,
  realmTag,
} from "./realm.ts";
export type { RealmFound, RealmTyped } from "./realm.ts";
export {
  deviceCheckCode,
  deviceCodeState,
  deviceCommitment,
  deviceKeyHash,
  newDeviceKey,
  newDeviceNonce,
  openDeviceOutcome,
  requestDeviceCode,
  revealDeviceNonce,
} from "./device-code.ts";
export type {
  ClaimedBy,
  DeviceAsking,
  DeviceCode,
  DeviceCodeState,
  DeviceKey,
  DeviceOutcome,
} from "./device-code.ts";
export {
  answerMessage,
  base64url,
  discoverySignaller,
  fromBase64,
  guestGrantOfferKey,
  handOffOfferKey,
  locate,
  locateHash,
  locatorHash,
  NotFound,
  TooMany,
  offerKey,
  pathsOf,
  CoreOffline,
  discoveryAnswerMs,
  DiscoveryUnanswered,
  coreNotConnectedRefusal,
  isCoreOffline,
  isKeyRefused,
  KeyRefused,
  proofRefusal,
  protocolVersion,
  readLinkFragment,
  reportDeadEnd,
  sessionOfferKey,
} from "./discovery.ts";
export { clientManifestMessage, verifyClientManifest } from "./client-manifest.ts";
export type { ManifestToCheck } from "./client-manifest.ts";
export {
  coreKeyFollowing,
  coreRekeys,
  discoveryRekeys,
  followingKey,
  rekeysOf,
  rekeysPath,
} from "./rekey-chain.ts";
export type { KeyFollow, RekeySource } from "./rekey-chain.ts";
export type { KeyFollowing } from "./discovery.ts";
export type {
  DeadEndCause,
  DeadEndReason,
  DiscoveryClient,
  DiscoverySignalling,
  Families,
  Family,
  HasIpv6,
  Held,
  Proving,
  LinkFragment,
  Located,
} from "./discovery.ts";
export { rtcTogetherSocket } from "./rtc-together.ts";
export { mediaCarrierOf, readMediaCarrierFrom, tellMediaCarriers } from "./media-carrier.ts";
export { forgetSteps, noteStep, stepsSoFar } from "./steps.ts";
export type { StringStorage } from "./steps.ts";
export {
  ownMediaLoadsSender,
  sendOwnMediaLoadsBy,
  type MediaCredentials,
} from "./media-credentials.ts";
export type { Description, Signaller } from "./rtc-connect.ts";
export type { CarrierSeen } from "./rtc-transport.ts";
export {
  candidatePairsOf,
  pairsReportedMost,
  routeOf,
  type CandidatePairSeen,
  type RouteSeen,
} from "./rtc-pairs.ts";
export {
  ApiProblem,
  attachLogDetail,
  clientProblemOf,
  dataOrThrow,
  failureText,
  noteForTheLog,
  oneLine,
  problemFromAnswer,
  recentFailures,
  recentFailuresMost,
  reportFailure,
  reportsSentMost,
  sendFailuresTo,
  strangerProblemOf,
  throwIfRefused,
} from "./problem.ts";
export type {
  ClientBuild,
  ClientProblem,
  FailureFacts,
  FailureSend,
  RecentFailure,
  ReportBound,
  SentLevel,
  SentLine,
  StrangerProblem,
} from "./problem.ts";
export type { ProblemBody, ProblemCode, ProblemWithCode, UnknownProblemBody } from "./problem.ts";
export { reportUncaught, type UncaughtTarget } from "./uncaught.ts";
export type { WaitOptions } from "./ready.ts";
export {
  browserTogetherSocket,
  everyRight,
  noRight,
  overReason,
  readTogetherMessage,
  startingTuning,
  coreProtocolVersion,
} from "./together.ts";
export type {
  CannotKeepUp,
  CastEndPlace,
  DeviceRole,
  DeviceStatus,
  GroupEvent,
  GroupState,
  GroupView,
  OpenTogetherSocket,
  PlaybackReport,
  PlaybackRights,
  RosterDevice,
  RosterMember,
  Standing,
  SyncTuning,
  TogetherEndReason,
  VoiceSignal,
} from "./together.ts";
export {
  answerUnknownKeysBy,
  reportUnknownKey,
  type UnknownKeyChannel,
} from "./together-unknown-key.ts";
export {
  createTogetherConnection,
  expectedGroupPositionMs,
  pingEveryMs,
  castReportEveryMs,
} from "./together-connection.ts";
export { isGroupToPlay, isLeaderOf, leaderOf } from "./together-roster.ts";
export { createLiveConnection } from "./live-connection.ts";
export { scrubPauseWindowMs } from "./together-lead.ts";
export type {
  CastSending,
  CastToReceive,
  GuestReady,
  LiveConnection,
  LiveSnapshot,
} from "./live-connection.ts";
export type { PictureChoice, PlaybackPicture, SubtitleOption } from "./playback-picture.ts";
export type {
  PlaybackSound,
  PlayerSoundRange,
  SoundChannel,
  SoundChoice,
  SoundTrack,
} from "./playback-sound.ts";
export { playerSoundRangeIn } from "./playback-sound.ts";
export type {
  CarriesPictureChoices,
  CarriesSoundChoices,
  ConnectionStatus,
  GroupCommand,
  PlayerNote,
  PlayerState,
  Press,
  RelaysVoiceSignals,
  TellsCannotKeepUp,
  TellsPlaybackAlone,
  TellsStanding,
  TellsCastState,
  TogetherConnection,
  TogetherSnapshot,
  VoiceCallStep,
} from "./together-connection.ts";
export type { TellsLink } from "./together-link.ts";
export type { CastState } from "./cast-state.ts";
export { createTogetherVoice, partnerGainMost } from "./together-voice.ts";
export type {
  TogetherVoice,
  TogetherVoiceOptions,
  VoiceSnapshot,
  VoiceStatus,
} from "./together-voice.ts";
export { microphoneFailureOf } from "./together-voice-call.ts";
export type {
  MicrophoneFailure,
  MicrophoneProcessing,
  VoiceFailure,
  HeardLevel,
  VoiceCall,
  VoiceCallEvents,
  VoiceCallSetup,
  VoiceCallState,
  VoiceDevices,
  VoiceMicrophone,
  VoiceTrack,
  VoicePartner,
} from "./together-voice-call.ts";
export { isVoiceLive } from "./voice-live.ts";
export { isFollowingAGroup } from "./following-a-group.ts";
export { driftCorrection, expectedPositionMs } from "./together-drift.ts";
export { followGroup, tellsNoFilmHere } from "./together-follow-group.ts";
export { waitAheadAtMostMs } from "./together-follow.ts";
export { personsMovesOf } from "./together-own-moves.ts";
export type { FollowedMedia } from "./together-media.ts";
export {
  isAskedToPlay,
  isWaitingToPlay,
  loadedAheadMsOf,
  startGateOf,
  startGateWaitChangedEvent,
} from "./start-gate.ts";
export {
  heavyChunkLoadKbps,
  readyAheadOf,
  refillAfterStallOf,
  runAfterStallMs,
  setReadyAheadPercent,
  tellNextChunkLoadMs,
} from "./ready-ahead.ts";
export type { NextChunkLoad, NextChunkLoadFrom, ReadyAhead } from "./ready-ahead.ts";
export type { GatedMedia, StartGate, StartWait } from "./start-gate.ts";
export {
  foreseenStepDownOf,
  playerForesawStepDownEvent,
  stepDownForeseer,
} from "./step-down-foresight.ts";
export type { ForeseenStepDown } from "./step-down-foresight.ts";
export {
  catchUpSeekEvent,
  chunkLoadedOf,
  groupJumpedEvent,
  fellBehindEvent,
  holdLoadingEvent,
  loadingHoldOf,
  loadingRunwayEvent,
  loadingRunwayOf,
  playerBufferedFirstEvent,
  playerLoadedChunkEvent,
  playerMovedItselfEvent,
  playerMovedSoundEvent,
  playerSwitchedQualityEvent,
  qualitySwitchedOf,
  soundMovedOf,
} from "./together-player-events.ts";
export { PlaybackTold } from "./together-leader.ts";
export { toldTheCastHowItPlays, workedByTheRemote } from "./receiver-panels.ts";
export type { HowItPlays, PanelSessions, RemotesPanel } from "./receiver-panels.ts";
export { putOnCommands } from "./together-put-on.ts";
export {
  isMeantToPlay,
  isPausedAsAsked,
  sayInterestOf,
  sendInterest,
  type SaidInterest,
} from "./playback-interest.ts";
export {
  soloStartWindow,
  startPlaceOf,
  startWindowCauseOf,
  startWindowOf,
  windowAskedFor,
  type StartCause,
  type StartPlace,
  type StartWindow,
  type StartWindowCause,
} from "./start-window.ts";
export {
  askReadyEveryMs,
  linkShareForQuality,
  MovingDown,
  stillCannotKeepUp,
  type KeepingUp,
  type LadderOffer,
  type MovingDownOptions,
} from "./moving-down.ts";
export {
  askUntilAnswered,
  isPlaybackGone,
  mediaBackAfterFailureMs,
  reopenAtMostEveryMs,
  reopenWaitsMs,
  timedAsk,
  type AskAttempt,
  type AskTiming,
  type ReopenAt,
} from "./playback-reopen.ts";
export {
  mayPass,
  ReportRefused,
  reportSeqCounter,
  sendReport,
  type PlayReport,
  type ReportAnswer,
  type ReportTo,
} from "./playback-report.ts";
export {
  leavePlayback,
  ownPlaybackAsked,
  requestPlayback,
  requestTogetherPlayback,
  type AskedAgain,
  type LeftFor,
  type OwnAsk,
  type OwnAskAdded,
  type OwnAskCause,
  type OwnAskExtras,
  type PlaybackAsked,
  type PlaybackDecision,
  type ViewersSound,
  type ViewersStartAsked,
} from "./playback-request.ts";
export type {
  ChunkLoaded,
  LoadingHold,
  LoadingRunway,
  QualitySwitched,
  SoundMoved,
} from "./together-player-events.ts";
export {
  pageActivation,
  playedMutedEvent,
  readyForSoundAtTap,
  soundOnAtTap,
} from "./together-sound.ts";
export { healPageAudio, keepPageAudio, setPageAudio } from "./page-audio.ts";
export type { PageAudio } from "./page-audio.ts";
export { shownWithin } from "./shown-page.ts";
export type { ShownPage, ShownWithin } from "./shown-page.ts";
export type { MediaProbe, PlayableFormats } from "./playable-formats.ts";

/** The npm name of this package, exported so the workspace wiring has something to resolve. */
export const sdkPackageName = "@orpheum/sdk";
export { carrierText, carriesMediaOver, mediaPathNow } from "./media-carrier.ts";
export { signMediaLoad } from "./media-credentials.ts";
export {
  type VoiceLossReport,
  VoiceBitrateFollower,
  voiceBitrates,
  voiceCodecOrder,
  voiceLossReportOf,
  voicePacketMs,
  withOpusSettings,
} from "./together-voice-codec.ts";
export {
  keepLast,
  levelOf,
  loudestSinceTaken,
  nextVoiceLevelling,
  noiseFloorOf,
  voiceGainHighestLooks,
  voiceLevelLookEveryMs,
  voiceLevellingAtStart,
} from "./together-voice-level.ts";
export type { MicrophoneMeasured } from "./together-voice-level.ts";
export { refusedPlaybackOf, voiceCallStatsOf } from "./together-voice-stats.ts";
export { voiceCallDiagnosisOf } from "./together-voice-diagnosis.ts";
export type { VoiceCallDiagnosis, VoiceCallReading } from "./together-voice-diagnosis.ts";
export {
  heldRelayCredentials,
  holdRelayCredentials,
  voiceRelayAfterMs,
} from "./together-voice-relay.ts";
export type {
  VoiceAttempt,
  VoiceBrowser,
  VoiceEffectiveType,
  VoiceNetworkType,
  VoiceRelay,
  VoiceRelayAccount,
} from "./together-voice-relay.ts";
export type { VoiceCallStats, VoicePlayback } from "./together-voice-stats.ts";
export type {
  DataChannelState,
  IceCandidateErrorEvent,
  IceCandidateEvent,
  IceConnectionState,
  IceGatheringState,
  IceServer,
  NewPeer,
  PeerConnectionState,
  RtcConfig,
  RtcDataChannel,
  RtcPeer,
  RtcStats,
  SessionDescription,
  SignalingState,
} from "./rtc-types.ts";
