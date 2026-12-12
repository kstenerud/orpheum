// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's device part: the This device page (thisDevice) and the person's list of
 * devices (devices), added as the first of their modules loads (devices-words.ts), never with the
 * first page (home-imports.test.ts holds it).
 */
export const enDevices = {
  thisDevice: {
    heading: "This device",
    explain: "This device's own settings, kept for it alone.",
    name: "Its name",
    elsewhere: "Your other devices are on your account page.",
    notListed: "This browser is not one of your devices: sign in again to name it.",
    nameSaved: "Saved",
    soundOffsetNotKept: "This device could not keep its sound timing: {{problem}}",
    soundTiming: {
      open: "Sound timing test",
      back: "Back to This device",
      heading: "Sound timing",
      explain:
        "The test clip plays as your films do. Each second the picture flashes and a beep sounds. In the player's menu, move the sound earlier or later until each beep comes with its flash. The timing is kept with this device for every film.",
      play: "Play the test clip",
      making: "The server is making the test clip. This page shows it once it is ready.",
    },
    magnification: {
      heading: "Magnification",
      explain:
        "How large this device draws everything but the film itself: text, posters and buttons. Smaller fits more on the screen. Unless you choose, a TV draws at {{television}}% and other devices at {{other}}%. Kept in this browser.",
      legend: "Draw at",
      automatic: "Automatic: {{percent}}%",
      percent: "{{percent}}%",
    },
    subtitleStyle: {
      heading: "Subtitle style",
      explain:
        "How subtitles are drawn on this device for every film and series you have not chosen a style for in the player. Unless you choose, a TV draws them Simple and other devices Automatic.",
      legend: "Draw subtitles",
      automatic: "Automatic: simply, unless their styling matters",
      simple: "Simple: always as plain text",
      full: "Full: always as their author styled them",
    },
    controller: {
      heading: "Game controller",
      explain:
        "Which face button of a game controller is OK; the other one is Back. Kept in this browser.",
      legend: "OK is",
      automatic: "Automatic, by the controller's make",
      bottom: "The bottom button",
      right: "The right button",
    },
  },
  devices: {
    heading: "Your devices",
    all: "All devices ({{count}})",
    thisDevice: "This device",
    signedIn: "Signed in",
    signedOut: "Signed out",
    addedAndUsed: "Added {{added}}, last used {{used}}",
    rename: "Rename",
    remove: "Remove",
    removeLabel: "Remove {{name}}; it is signed out",
    removeQuestion: "Remove {{name}}?",
    removeConsequence:
      "{{name}} is signed out, and signs in again only with a password or a code it shows.",
    removeConfirm: "Remove it",
    byCode: "Activated by a code",
    byCodeNotice:
      "A device activated by a code watches and hosts as you. If you don't know one of those below, remove it.",
    signOutElsewhere: "Sign out everywhere else",
    signOutElsewhereQuestion: "Sign out everywhere else?",
    signOutElsewhereConsequence: "Every other device must sign in again.",
    signOutElsewhereConfirm: "Sign them out",
  },
};
