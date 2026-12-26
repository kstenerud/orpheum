// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's part for the bar of what plays and its chips (D722 §6, D740's slice 7,
 * D752), added with the bar (now-playing-words.ts), which every page but a television's draws, idle
 * or playing.
 */
export const enNowPlaying = {
  nowPlaying: {
    bar: "Now playing",
    nothing: "Nothing playing",
    toVideo: "Back to the video",
    toRemote: "Open the remote",
    play: "Play",
    close: "Close",
    endsAt: "Ends {{time}}",
    stopQuestion: "Stop for everyone?",
    stopConsequenceOne:
      "{{names, list}} is watching with you. Closing stops the film for all {{count}} of you and ends the session.",
    stopConsequence:
      "{{names, list}} are watching with you. Closing stops the film for all {{count}} of you and ends the session.",
    stopConfirm: "Stop for everyone",
    keepWatching: "Keep watching",
    // The way back's second line (P9; player-back.tsx's wayBackLine).
    wayBackEpisode: "{{show}} · S{{season}} E{{episode}}",
    wayBackYearAndGenres: "{{year}} · {{genres}}",
    asLastHeard: "As last heard: reconnecting to the server",
    place: "{{at}} / {{length}}",
    sheet: {
      label: "Playing on and watching with",
      playingOn: "Playing on",
      watchingWith: "Watching with",
    },
    chip: {
      here: "This device",
      handingOver: "→ {{screen}}…",
      on: "On {{screen}}",
      alone: "Alone",
      together: "Together",
      with: "With {{count}}",
      invited: "Invited · waiting",
      withHost: "With {{host}}",
      // The session, or one's part in it, on another of one's devices (D867 §7).
      elsewhere: "Together elsewhere",
      elsewhereNamed: "Together on {{device}}",
      outputName: "Playing on: {{label}}",
      companyName: "Watching with: {{label}}",
      pillName: "Playing and watching: {{label}}",
    },
    handOver: {
      waiting: "Waiting for {{screen}} · {{seconds}} s",
      hint: "Press OK on the {{screen}} screen's remote. It'll pick up at {{at}}.",
      noAnswer: "{{screen}} didn't answer",
      declined: "{{screen}} said no.",
      stillHere: "It may be asleep or on another app. You're still watching here.",
      stillHereDeclined: "You're still watching here.",
      tryAgain: "Try again",
      pickAnother: "Pick another",
      cancel: "Cancel",
    },
  },
};
