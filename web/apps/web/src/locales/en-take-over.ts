// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's Take over (D872): the sheet's Playing rows, another device's facts and
 * Take over, and the dialog on the device taken from, added as the sheet's code loads
 * (take-over-words.ts), never with the first page (home-imports.test.ts holds it).
 */
export const enTakeOver = {
  // The sheet's Local devices, a device's details and their questions (D875; plans/local-devices.md
  // §9). {{film}} is the film moved, {{own}} this device's, {{there}} where the film plays now,
  // {{mine}} the receiver this device casts to.
  localDevices: {
    heading: "Local devices",
    thisDevice: "This device",
    thisTelevision: "This TV",
    kind: {
      orpheum: "Orpheum app",
      googleCast: "Chromecast",
      airPlay: "AirPlay",
    },
    airPlay: "AirPlay",
    playing: "Playing",
    paused: "Paused",
    idle: "Idle",
    on: "on {{name}}",
    from: "from {{name}}",
    readyOn: "Ready on {{name}}",
    readyFor: "Ready for {{name}}",
    times: "{{at}} / {{length}} · {{state}}",
    none: "Any device on this network that has Orpheum open and is signed in as you will show up here.",
    whatItPlays: "What that device plays",
    onThisDevice: "On this device",
    nothingPlaying: "Nothing playing",
    readyToBeCastTo: "Ready to be cast to.",
    back: "Back",
    button: {
      takeOverCast: "Take over cast",
      moveHere: "Move here",
      moveTo: "Move to {{mine}}",
      castTo: "Cast to {{device}}",
    },
    line: {
      takeOverCast: "Keeps playing on {{there}}, controlled from here.",
      moveHere: "Stops there, and plays on this device.",
      moveHerePaused: "Stops there, and waits here, paused.",
      moveTo: "Stops there, and plays on {{mine}}.",
      moveToPaused: "Stops there, and waits on {{mine}}, paused.",
      ownStopsHere: "{{own}} stops here.",
      ownStopsOn: "{{own}} stops on {{mine}}.",
      ownStops: "{{own}} stops.",
      castTo: "Plays there, controlled from here.",
      castToMoves: "Moves there from {{mine}}.",
      castToNothing: "What you play next plays there.",
      filmStops: "{{film}} stops.",
      stopCasting: "{{own}} comes back to this device, and plays on.",
      stopCastingPaused: "{{own}} comes back to this device, paused.",
      stopCastingNothing: "{{mine}} disconnects.",
      airPlay: "Choose another AirPlay device, or bring the film back here.",
      airPlayElsewhere:
        "Bring the film back here first. Then this device can cast, or take over what plays there.",
    },
    ask: {
      castTo: "Cast to {{device}}?",
      castToOwn: "{{own}} plays on {{device}}, controlled from this device.",
      castToMoves: "{{own}} moves from {{mine}} to {{device}}.",
      castToNothing: "What you play next plays on {{device}}.",
      filmStopsThere: "{{film}} stops there. Its place is kept.",
      filmStopsOn: "{{film}} stops on {{there}}. Its place is kept.",
      filmStopsSender: "{{film}} stops there, and {{sender}}'s cast ends.",
      cast: "Cast",
      takeOverCast: "Take over the cast to {{there}}?",
      takeOverCastLine:
        "{{film}} keeps playing on {{there}}, controlled from this device instead of {{device}}.",
      moveHere: "Move {{film}} here?",
      moveHereLine: "It stops on {{there}} and plays on this device, from where it is.",
      moveHerePaused: "It stops on {{there}} and waits on this device, paused, from where it is.",
      moveTo: "Move {{film}} to {{mine}}?",
      moveToLine: "It stops on {{there}} and plays on {{mine}}, controlled from this device.",
      moveToPaused:
        "It stops on {{there}} and waits on {{mine}}, paused, controlled from this device.",
      move: "Move",
      ownStopsHere: "{{own}} stops here. Its place is kept.",
      ownStopsOn: "{{own}} stops on {{mine}}. Its place is kept.",
      ownGoesBack: "{{own}} goes back to {{sender}}, paused.",
      guests: "{{guests}} come along, and watch it with you.",
      stopCasting:
        "{{own}} stops on {{mine}}, and comes back to this device, playing on from where it is.",
      stopCastingPaused: "{{own}} stops on {{mine}}, and comes back to this device, paused.",
    },
  },
  takeOver: {
    // The sheet's Playing, each of the person's devices with a film open (D872 §1).
    device: {
      thisDevice: "This device",
      on: "{{device}} on {{receiver}}",
      airPlay: "AirPlay",
    },
    // Another device's facts and Take over (D872 §2–§4).
    state: "Now",
    isPlaying: "Playing",
    isPaused: "Paused",
    where: "Plays on",
    ownScreen: "Its own screen",
    lastSeen: "Last seen",
    takeOver: "Take over",
    // Where this device and the one taken from both cast, a button for each receiver (D874 §7).
    continueOn: "Continue on {{receiver}}",
    back: "Back",
    cancel: "Cancel",
    playHereInstead: "Play here instead",
    unreachable:
      "This device can't reach {{receiver}}. Play the film here instead? It stops playing there.",
    // On the device whose film another took over, home by then (D872 §5).
    takenOver: {
      by: "{{device}} took over your film",
      byAnother: "Another of your devices took over your film",
      explained: "It carries on there from where you were. Take back to carry on here.",
      ok: "OK",
      takeBack: "Take back",
    },
  },
} as const;
