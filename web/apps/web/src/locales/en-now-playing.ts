// SPDX-License-Identifier: MPL-2.0

/**
 * The English catalogue's part for the bar of what plays elsewhere and its session card (D722 §6,
 * §7), added as the bar's code loads (now-playing-words.ts), never with the first page
 * (home-imports.test.ts holds it): a page with no cast and no session draws none of them.
 */
export const enNowPlaying = {
  nowPlaying: {
    bar: "Now playing",
    nothing: "Nothing playing",
    toPlayer: "Open the player: {{title}}",
    castTo: "Casting to {{name}}: the session card",
    together: "Watching together, {{count}} in the session: the session card",
    openCard: "{{title}}: the session card",
    on: "On {{name}}",
    with: "With {{count}}",
    asLastHeard: "As last heard: reconnecting to the server",
    card: "What is playing",
    place: "{{at}} of {{length}}",
    changeDevice: "Change device",
    devices: "Play on another device",
    watchingWith: "Watching together with {{names, list}}",
    watchingAlone: "Watching together: nobody else has joined yet",
    invite: "Invite",
    backToPlayer: "Back to the player",
  },
};
