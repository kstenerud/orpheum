// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's casting part (D337, D364): the casting page and its list of devices to
 * cast to, the receiver's question, line and ready page, and the remote of a session's film, added
 * as the first module that asks for one loads (cast-words.ts), never with the first page
 * (home-imports.test.ts holds it).
 */
export const enCast = {
  cast: {
    page: "Cast",
    heading: "Cast to",
    // The picker's name and heading, where a Play plays: here or on a device (D740 §1, board 25).
    playOn: "Play on",
    // The Play button's picker (D740 §1; the handoff's boards 1 and 25).
    thisDevice: "This device",
    // On a television (D740's board 44).
    thisTelevision: "This TV",
    playsHere: "Plays here, in this window",
    playsOnTelevision: "Plays here, on this TV",
    playingHere: "Playing here now",
    notInFront:
      "{{name}} has no Orpheum tab in front. Bring an Orpheum tab to the front on it, then cast again.",
    castingHere:
      "{{name}} is casting to this device, so this device cannot cast to it. Stop that cast on {{name}} first.",
    reconnecting: "Reconnecting to the server…",
    // The picker's one row of the browser's own device list (D740 §1), naming only what this browser
    // offers: Chrome's Chromecast, Safari's AirPlay (the owner, 2026-12-18; D875 §9).
    chromecastSearch: "Find Chromecast…",
    airPlaySearch: "Find AirPlay…",
    playingOnAirPlay: "Playing on AirPlay",
    airPlayControls: "AirPlay controls",
    chromecastFailed: "The Chromecast could not take the cast. Try again.",
    // Under Cast to, while no device can take a cast (D867 §11).
    none: "Any device on this network with Orpheum open will show up here.",
    // Beside a receiver's Stop casting here over its film, the device that cast (D740's board 45).
    fromSender: "From {{name}}",
    asking: "Asking {{name}}…",
    cancelRequest: "Cancel casting request",
    answered: {
      declined: "{{name}} declined.",
      unanswered: "{{name}} did not answer.",
      ended: "The cast to {{name}} ended before it started.",
      stopped: "You cancelled the casting request to {{name}}.",
    },
    soundOn: {
      television: "Press OK to turn the sound on",
      touch: "Tap to turn the sound on",
      pointer: "Click to turn the sound on",
    },
    ready: "Ready, controlled from {{name}}",
    notReceiving: "This device is not being cast to.",
    toHome: "Go to the home page",
    aFilm: "A film",
    playingOn: "Playing on {{name}}",
    on: "On: {{name}}",
    playingFilmOn: "Playing {{film}} on {{name}}",
    castingTo: "Casting to {{name}}. It plays what the group plays.",
    backToTheFilm: "Back to the film",
    playback: {
      direct: "Original",
      converted: "Converted",
      atRate: "{{how}} {{rate}}",
      playing: "Playing: ",
      connection: "Connection: ",
    },
    testers: {
      device: "How the device cast to plays:",
      soundTrack: "Sound track: {{track}}",
      subtitles: "Subtitles: {{track}}",
    },
    dataSaver: {
      /** The device cast to is refused "This network is limited": the server has not seen it since it started (D850 §3). */
      notSeen:
        "The server hasn't heard from the device cast to since it started, so it doesn't know its network yet. Try again in a moment.",
    },
    soundOffset: {
      field: "Sound timing there, in ms: more is later, less is earlier",
      thatDevice: "That device",
      thatDeviceEarlier: "That device earlier",
      thatDeviceLater: "That device later",
    },
    readyOn: "Ready on {{name}}. What you play now plays there.",
    stop: "Stop casting",
    stopHere: "Stop casting here",
    /** Stop casting's confirm, the sender's and the receiver's (D822). */
    stopQuestion: "Stop casting?",
    stopConsequence: "The film stops playing on {{name}}, and {{name}} disconnects.",
    stopHereQuestion: "Stop casting here?",
    stopHereConsequence:
      "The film stops playing here, and goes back to the device that cast it, where it stood.",
    /** The castee page's ending of the cast, in full screen's place, and its confirm (D803). */
    end: "End the cast",
    endQuestion: "End the cast?",
    endConsequence:
      "{{name}} stops playing the film, and it comes back to this device where it stood.",
    endConfirm: "End the cast",
    keepCasting: "Keep casting",
    sendingOn: "Sending it to the device you cast to…",
    over: {
      lost: "The cast ended: the server no longer knows it.",
      /** Its receiver took another sender's cast in its place (D804). */
      takenByAnother: "Another device took over {{name}}.",
      /** Its receiver cast the film onward to another device (D809). */
      castOnward: "{{name}} cast the film on to another device, so it is back here, paused.",
      /** Its receiver, a device of the person's, took another film over (D875 §7 item 8). */
      playsOther: "{{name}} is playing something else now.",
      /**
       * Its receiver gone silent, or the cast no longer the server's, with no reason given: closed after
       * a long pause, crashed, or the server restarted (D875 §16, amending D555 §5).
       */
      unexpected: "The cast to {{name}} ended unexpectedly.",
    },
    /** The castee not yet reached, on its Play page (D569 §1, amending D548 §9's "Reaching"). */
    connecting: "Connecting to {{name}}…",
    /** The castee reached, yet to show its first picture (D569 §1). */
    loading: "Loading on {{name}}…",
    /** A cast's start gone about 20 s with no picture (D569 §4). */
    slowToStart: "{{name}} is slow to start",
    /** Ends a cast being started, as Stop casting does (D569 §5). */
    cancel: "Cancel",
    /** The castee ready, standing paused (D569 §3). */
    pausedOn: "Paused on {{name}}",
    /** The castee reached, holding the cast for a press on its own remote (D468 §2, D564 §2). */
    waitingForOK: "Waiting for OK on {{name}}",
    /** The castee's Play page's own connection to the server lost, reconnecting (D553 §4). */
    serverLost: "Can't reach the server",
    /** The castee's Up next put away on this device (D548 §3). */
    dismissUpNext: "Dismiss",
    /** The remote pad's volume steps (D548 §6), on the castee's Play page (remote-pad.tsx). */
    pad: {
      volumeDown: "Volume down",
      volumeUp: "Volume up",
    },
    /**
     * Rename this screen (D773 §4, D817 §1): the cast's remote's ⚙ entry, where the screen taking the
     * cast is one of the person's own devices, and its dialog (name-this-screen.tsx).
     */
    nameThisScreen: {
      open: "Rename this screen…",
      heading: "Rename this screen",
      explain: "Give the screen showing your cast a name, so you can tell it apart in Play on.",
      name: "Name",
      save: "Save",
      cancel: "Cancel",
    },
  },
};
