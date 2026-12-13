// SPDX-License-Identifier: MPL-2.0

/**
 * The words of a page's frame (page.tsx), of where a page is and the way up (D367), and of a
 * library's own choices (D349 §8, D366 §5).
 */
export const enNavigation = {
  page: {
    needsYou: "Needs you",
  },
  trail: {
    label: "Where you are",
    up: "‹ {{name}}",
    episode: "{{code}} {{name}}",
    season: "S{{season}}",
    episodeNumber: "E{{number}}",
    playing: "Playing",
    home: "Home",
  },
  magnification: {
    open: "Display",
    heading: "Magnification",
    label: "Draw this device at",
    field: "Magnification, in percent",
    unit: "%",
    automatic: "{{percent}}%, this device's own",
    set: "{{percent}}%",
    smaller: "{{step}}% smaller",
    larger: "{{step}}% larger",
    backToAutomatic: "Back to this device's own, {{percent}}%",
  },
  libraryConfigure: {
    open: "Configure",
    heading: "{{library}}",
    showInFilms: "Show in Films",
    showInSeries: "Show in Series",
    showInFilmsText: "Films gathers this library's films. Off, they show only here.",
    showInSeriesText: "Series gathers this library's series. Off, they show only here.",
    showOnHome: "Show on Home",
    showOnHomeText:
      "Home shows what you are watching and what is new from this library. Off, it adds nothing to Home and stays here.",
    yoursAlone: "These are your own choices; no one else's pages change.",
    manage: "Manage this library",
    close: "Close",
  },
  /** A dialog's own words (modal-dialog.tsx). */
  dialog: {
    cancel: "Cancel",
    done: "Done",
  },
  /** A banner's own words (banner.tsx). */
  banner: {
    dismiss: "Dismiss",
    remindTomorrow: "Remind me tomorrow",
  },
  /** A status note's own words (status-note.tsx). */
  statusNote: {
    tryAgain: "Try again",
  },
  /** A poster row's arrows, for a mouse (poster-row.tsx). */
  posterRow: {
    scrollBack: "Scroll left",
    scrollOn: "Scroll right",
  },
};
