// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's Take over (D872): the sheet's Playing rows, another device's facts and
 * Take over, and the dialog on the device taken from, added as the sheet's code loads
 * (take-over-words.ts), never with the first page (home-imports.test.ts holds it).
 */
export const enTakeOver = {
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
    back: "Back",
    cancel: "Cancel",
    playHereInstead: "Play here instead",
    playHere: "Play here",
    castAgain: "Cast to {{receiver}} again",
    unreachable:
      "This device can't reach {{receiver}}. Play the film here instead? It stops playing there.",
    castOrPlay:
      "The film is yours now. Pick {{receiver}} in Chrome's list to carry on there, or play it here.",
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
