// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's part for the bar of what plays elsewhere and the phone's card (D722 §6,
 * D740's slice 7), added as the bar's code loads (now-playing-words.ts), never with the first page
 * (home-imports.test.ts holds it): a page with no cast and no session draws none of them.
 */
export const enNowPlaying = {
  nowPlaying: {
    bar: "Now playing",
    sessionBar: "Watch together",
    nothing: "Nothing playing",
    toVideo: "Back to the video",
    toRemote: "Open the remote",
    toSession: "Open the session",
    backToVideo: "Back to video",
    remote: "Remote",
    session: "Session",
    castTo: "Playing on {{name}}",
    castNone: "Play on another device",
    asLastHeard: "As last heard: reconnecting to the server",
    on: "On {{name}}",
    with: "with {{names, list}}",
    withStart: "With {{names, list}}",
    place: "{{at}} / {{length}}",
    idle: "Watching together · nothing playing",
    waiting: "{{names, list}} are waiting",
    waitingOne: "{{names, list}} is waiting",
    nobodyYet: "Nobody else has joined yet",
    people: "In the session: {{names, list}}",
    chip: {
      here: "This device",
      handingOver: "→ {{screen}}…",
      alone: "Alone",
      with: "With {{count}}",
      invited: "Invited · waiting",
      withHost: "With {{host}}",
      outputName: "Playing on: {{label}}",
      companyName: "Watching with: {{label}}",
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
