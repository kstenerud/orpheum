// SPDX-License-Identifier: MPL-2.0

// The browser's side of the SDK: what needs a DOM, WebRTC, a service worker or the page's storage.
// @orpheum/sdk holds what any client shares and compiles with no DOM; see README.md.
export {
  audioContextClass,
  browserDeviceFacts,
  codecAnswersFrom,
  countAudioOutputs,
  deviceReportFrom,
  fireTvHintOf,
  fireTvPattern,
  isFireTv,
  labCodecs,
  labFeatureNames,
  measureAudioLatency,
  nativeHlsTypes,
} from "./device-report.ts";
export type {
  AudioLatency,
  CodecAnswer,
  CodecProbe,
  DeviceFacts,
  DeviceReport,
  LabFeature,
} from "./device-report.ts";
export { buildMetaName, buildOf, buildOfPage, describedCheckout } from "./page-build.ts";
export type { RunProgram } from "./page-build.ts";
export { openLoopback, receivedLevelOf, testLoopback, toneTrack } from "./rtc-loopback.ts";
export type { Loopback, LoopbackResult } from "./rtc-loopback.ts";
export {
  answerLoad,
  askPathOf,
  carryMediaOver,
  isAnsweredUnredirected,
  isClaimMessage,
  isFetchMessage,
  isPathMessage,
  isPathNoteMessage,
  isPathQueryMessage,
  loadAfterAsking,
  mediaPathPrefix,
  networkFetch,
  relayedAheadBytes,
  reportPathNotes,
  responseFromPort,
  sayMediaGoesOverHttp,
} from "./rtc-media.ts";
export type { MediaPath } from "./worker-control.ts";
export {
  controlWaitMs,
  isPageWorkerBypassed,
  isWorkerBypassed,
  isWorkerProbe,
  NoServiceWorker,
  PageNotControlled,
  workerProbeAnswer,
  workerProbePath,
  workerProbeResponse,
} from "./worker-control.ts";
export type {
  ClaimMessage,
  FetchMessage,
  PathMessage,
  PathNoteMessage,
  PathQueryMessage,
  PortLike,
} from "./rtc-media.ts";
export { browserVoiceDevices } from "./together-voice-browser.ts";
export type { BrowserVoiceDevices } from "./together-voice-browser.ts";
export {
  causeOfFrame,
  howFrozen,
  isPageHidden,
  longTasksOf,
  mainThreadSampleMs,
  mainThreadStallAtLeastMs,
  watchFreezes,
} from "./main-thread-freezes.ts";
export type {
  FrameScript,
  Freeze,
  FreezeWatch,
  LongTaskEntry,
  LongTaskObserverClass,
  LongTaskScope,
  LongTasks,
} from "./main-thread-freezes.ts";
export { browserPlayableFormats } from "./browser-playable-formats.ts";
export { trustedScriptAddress } from "./trusted-script-address.ts";
export { browserPage, newBrowserPeer } from "./browser-peer.ts";
export {
  appliedProcessingOf,
  levelMicrophone,
  meterMicrophone,
  mixToMono,
} from "./voice-web-audio.ts";
export type { LevelledMicrophone } from "./voice-web-audio.ts";
