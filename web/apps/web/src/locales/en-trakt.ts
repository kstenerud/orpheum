// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's Trakt part: a person's own link to their Trakt account, on their
 * account page (D610; plans/trakt.md, stage a), kept apart so the catalogue fits in one read
 * (en.ts).
 */
export const enTrakt = {
  trakt: {
    heading: "Trakt",
    off: "Trakt is turned off on this server.",
    none: "Link your own Trakt account, and the films and episodes you play here are sent to it, and what you watched there is marked watched here.",
    link: "Link Trakt",
    linkAgain: "Link again",
    starting: "Asking Trakt for a code…",
    enter: "Go to <traktLink>{{address}}</traktLink> and enter this code:",
    code: "Your code",
    waiting: "This page shows when you're linked.",
    cancel: "Cancel",
    linked: "Linked to Trakt as {{name}}.",
    whatIsSent:
      "The films and episodes you play here are sent to Trakt as they start and pause, and as watched each time you finish them here. So is what you mark watched by hand, and marking one unwatched removes its plays from your Trakt history. Extras, other videos, and a title with no TMDB, IMDb or TVDB id are not sent.",
    whatIsRead:
      "What you watched at Trakt is read from it within the hour, and the films and episodes here that it names are marked watched for you. Where you stopped partway at Trakt is where they resume here, unless you played or marked them here since. What you mark unwatched here stays unwatched unless you watch it again at Trakt.",
    unlink: "Unlink",
    unlinkAsked: "Unlink Trakt?",
    unlinkConsequence:
      "This server forgets your Trakt account, what it read from it and what was not yet sent, and asks Trakt to end its access. What you watched here stays, with how often. Nothing on Trakt is removed.",
    offerAsked:
      "Send what you watched here before you linked to Trakt too? Until you choose, only what you watch from now on is sent.",
    offerSend: "Send it",
    offerDecline: "Don't send",
    offerSending: "Sending what you watched here before you linked to Trakt, a little at a time.",
    offerDeclined: "What you watched here before you linked is not sent to Trakt.",
    offerSendNow: "Send it now",
    offerFailed: "That didn't go through. Try again.",
    unlinkedNotRevoked:
      "Unlinked here, but Trakt did not answer. Remove Orpheum from your connected apps at trakt.tv.",
    needsLinkingAgain: "Trakt no longer accepts this server's link to {{name}}. Link it again.",
    expired: "The code expired before it was entered. Start again for a new one.",
    denied: "The link was declined at trakt.tv.",
    accountLimit:
      "Your Trakt account has as many connected apps as it may. Remove one at trakt.tv, then start again.",
    failedTrakt: "Trakt did not finish the link. Start again.",
    startFailed: "Trakt did not start the link. Try again.",
    notAnswering:
      "Trakt is not answering. What you finish watching here is sent to it once it answers again.",
    appRefused:
      "Trakt refuses this server's app, so linking and syncing with Trakt are unavailable until an update of Orpheum carries a new one. Nothing here is lost.",
    attribution: "Orpheum uses Trakt but is not endorsed or certified by Trakt.",
  },
} as const;
