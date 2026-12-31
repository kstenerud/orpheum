// SPDX-License-Identifier: MPL-2.0

/**
 * The player's second entry point, `@orpheum/player/without-hls`: what a page reads and asks of a
 * film before anything plays, none of which loads hls.js or JASSUB. Whether a volume can be set and
 * the volume heard, whether this device's Web Audio is late, the asks for a playback's first chunks
 * (D627), AirPlay's offer and handover (D523), and a receiver's film channel (D440 §2).
 *
 * A page that does not play imports the player from here alone. What reaches the package's own
 * entry (index.ts) reaches every module it names, hls.js among them, and the bundler places a module
 * by what reaches it, not by what is used of it: a film's page that read two of these through
 * index.ts loaded hls.js, 228 KB gzipped, before Play (the web audit of 2026-12-08, F1). The web
 * app's home-imports.test.ts builds it and holds each page to it.
 */

export {
  canSetVolume,
  heardVolumeOf,
  isWebAudioLate,
  levelByVolume,
  longestSoundOffsetMs,
  setHeardVolume,
  webAudioLateAboveMs,
} from "./heard-volume.ts";
export type { SoundLatencyMemory } from "./heard-volume.ts";
export { askStartAhead } from "./start-asks.ts";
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
export { chooseFilmChannel, filmChannelOf, hearFilmChannel } from "./film-channel.ts";
export type { FilmChannel } from "./film-channel.ts";
// Whether this is a handheld, which the bar's controls ask on every page (control-set-here.ts).
export { hasControlsBeyondThePage, isHandheld } from "./hidden.ts";
export type { HandheldSigns, HiddenPage } from "./hidden.ts";
// What a player's commands answer the media session by and seek with, so the web's
// player-commands.ts reaches them without hls.js (R41).
export { keepMediaActionsOf, watchMediaSession } from "./media-session.ts";
export type { MediaSessionAction } from "./media-session.ts";
export { seekTo } from "./seek-to.ts";
// The "Something's wrong" control's mark, which a Play page's controls send (D898 §4).
export { markProblemReportOpened, problemReportOpenedEvent } from "./problem-report-mark.ts";
