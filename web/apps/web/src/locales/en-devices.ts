// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's device part: the This device page (thisDevice) and the person's list of
 * devices (devices), added as the first of their modules loads (devices-words.ts), never with the
 * first page (home-imports.test.ts holds it).
 */
export const enDevices = {
  thisDevice: {
    heading: "This device",
    // The browser check's trial (same-network.md §3.7), to go once the trial has chosen.
    localCheckTrial: {
      heading: "Local network check (trial)",
      explain:
        "Open this page on two or more of your devices. Press Check on one: each other device with this page open tries to connect to it over the local network alone. Nothing is sent but the check.",
      thisIs: "This device: {{label}}",
      check: "Check",
      microphone: "Allow the microphone, then list again",
      checks: "Checks",
      trying: "{{label}}: trying…",
      opened: "{{label}}: connected in {{ms}} ms",
      noAnswer: "{{label}}: no connection in 30 seconds",
      own: "This device's candidates",
    },
    explain: "This device's own settings, kept for it alone.",
    name: "Its name",
    notListed: "This browser is not one of your devices: sign in again to name it.",
    nameSaved: "Saved",
    install: {
      button: "Install Orpheum web app",
      explain: "Orpheum gets its own window and its own icon.",
    },
    soundOffsetNotKept: "This device could not keep its sound timing: {{problem}}",
    soundTiming: {
      open: "Sound timing test",
      heading: "Sound timing",
      explain:
        "The test clip plays as your films do. Each second the picture flashes and a beep sounds. In the player's menu, move the sound earlier or later until each beep comes with its flash. The timing is kept with this device for every film.",
      play: "Play the test clip",
      making: "The server is making the test clip. This page shows it once it is ready.",
    },
    magnification: {
      heading: "Poster size",
      /**
       * The made-up films drawn under Poster size (D838 K76): each name and year its own field, so a
       * translator may change either. The owner's own pictures (plan §6), none a real film's.
       */
      examples: {
        poster01: { name: "The Cusp of Midnight", year: "2001" },
        poster02: { name: "The Clockmaker of Vienna", year: "1951" },
        poster03: { name: "Midnight Protocol", year: "1982" },
        poster04: { name: "The Mercury Initiative", year: "2008" },
        poster05: { name: "The Static Room", year: "2014" },
        poster06: { name: "The Seven Keys of Tangier", year: "1966" },
        poster07: { name: "Stratosphere Three", year: "1976" },
        poster08: { name: "The Glass Labyrinth", year: "1961" },
        poster09: { name: "The Crimson Horizon", year: "1955" },
        poster10: { name: "The Weightless Hour", year: "2023" },
        poster11: { name: "The Abyssal Reach", year: "1998" },
        poster12: { name: "The Frequency of Ashes", year: "2024" },
        poster13: { name: "The Winter Archive", year: "2004" },
        poster14: { name: "The Weight of the Wind", year: "2017" },
      },
      explain:
        "How large this device draws posters and the text under them, and nothing else. Smaller posters fit more in a row. Kept in this browser.",
    },
    display: {
      heading: "Screen edges",
      explain:
        "Some TVs cut off the edges of the picture. Fit Orpheum to this one, so that it fills the screen and nothing is lost. Kept in this browser.",
      calibrate: "Calibrate display",
    },
    calibrateDisplay: {
      heading: "Calibrate display",
      howTo: "Adjust each edge until the line disappears and you see only the arrow tips.",
      accept: "Accept",
      default: "Default",
      cancel: "Cancel",
      back: "Back",
      needsWholeScreen:
        "This page needs the whole screen, so that no bar of the browser hides an edge.",
      fullScreen: "Full screen",
      fullScreenRefused:
        "The browser kept its bar. Use its own full-screen setting, then calibrate.",
      topUp: "Move the top edge up",
      topDown: "Move the top edge down",
      bottomUp: "Move the bottom edge up",
      bottomDown: "Move the bottom edge down",
      leftLeft: "Move the left edge left",
      leftRight: "Move the left edge right",
      rightLeft: "Move the right edge left",
      rightRight: "Move the right edge right",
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
    heading: "Devices",
    listHeading: "Your devices",
    pageExplain: "Add a device, and see the devices signed in as you.",
    addHeading: "Add a phone or computer",
    ownLinkFor:
      "Your link: open it on another phone or computer, or scan the code with its camera, wherever it is. It signs no one in.",
    homeAddressFor:
      "At home: open this address on another phone or computer, or scan the code with its camera, on your home network.",
    more: "More for {{name}}",
    dates: "When",
    datesHeading: "{{name}}",
    close: "Close",
    all: "All devices ({{count}})",
    thisDevice: "This device",
    signedIn: "Signed in",
    signedOut: "Signed out",
    addedAndUsed: "Added {{added}}, last used {{used}}",
    rename: "Rename",
    remove: "Remove",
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
