// SPDX-License-Identifier: MPL-2.0

/** tokens.ts's colours, the first run of its `:root`: in a file of their own for their length. */

import { boxed, runOn, type Run } from "./token-sheet.ts";

export const colourTokens: Run = {
  group: "colour",
  declarations: [
    {
      notes: [
        boxed(
          "Dark for watching (owner, 2026-10-06): near-black, not black, with surfaces lighter as they",
          "rise; true black only behind video. Art supplies the colour; one coral accent marks the",
          "primary action, the current place and progress (ui-design-practice-2026-10-05.md §5.1). The",
          "background, the text and the accent are the logo's own: its dark ground, its ivory letters and",
          "its coral laurel (D251).",
        ),
      ],
      name: "color-scheme",
      value: "dark",
    },
    { name: "--color-background", value: "#0e0f14" },
    { name: "--color-surface", value: "#1c1c20" },
    { name: "--color-surface-raised", value: "#26262c" },
    { name: "--color-border", value: "#3a3a42" },
    { name: "--color-text", value: "#f3eee4" },
    { name: "--color-muted", value: "#a3a3ad" },
    {
      notes: [
        boxed(
          "A text box's example text, a search box's alone (D538): dimmer than secondary text and slanted",
          "(base.css), so it never reads as a value to delete (the owner, 2026-10-28, who took the muted",
          "grey for a pre-filled field), yet bright enough to read, 4.5:1 on the surface a text box fills",
          "itself with (WCAG 1.4.3).",
        ),
      ],
      name: "--color-placeholder",
      value: "#8a8a94",
    },
    {
      notes: [
        boxed(
          "The edge of a control whose edge is all that bounds it: a switch's track while off, a",
          "checkbox's box, a radio's ring, a stepper's frame (D538). 3:1 on a surface (WCAG 1.4.11).",
        ),
      ],
      name: "--color-control-edge",
      value: "#76767f",
    },
    {
      notes: [
        boxed(
          "A television's focused control's ground, lighter than any other grey, under the ring: from",
          "across a room the ring alone was too thin to find (D740's boards 41–46). A coloured control",
          "keeps its own colour.",
        ),
      ],
      name: "--color-focus-fill",
      value: "#4a4a54",
    },
    { name: "--color-accent", value: "#ffa891" },
    { name: "--color-accent-hover", value: "#ffc2b2" },
    { name: "--color-on-accent", value: "#2e0e06" },
    {
      notes: [
        boxed(
          "Two colours with one meaning each (D278 §4, the owner's choices from samples): yellow, signal",
          "yellow, for something wrong that needs fixing or could not be done, which never reads as the",
          "coral accent; and red for what cannot be undone, deep to fill its button under white words,",
          "bright for its words and outlines. Looked at on staging, in a browser and on a phone (VQ28).",
        ),
      ],
      name: "--color-warning",
      value: "#ffcc00",
    },
    { name: "--color-on-warning", value: "#111111" },
    {
      notes: [
        runOn(
          "The warning yellow toned toward the muted grey: a note worth seeing that is not wrong (D886).",
        ),
      ],
      name: "--color-warning-muted",
      value: "color-mix(in srgb, var(--color-warning) 60%, var(--color-muted))",
    },
    {
      notes: [
        runOn(
          "The warning triangle's edge, which keeps its yellow apart from a pale ground behind it.",
        ),
      ],
      name: "--color-icon-outline",
      value: "rgb(0 0 0 / 35%)",
    },
    {
      notes: [
        runOn(
          "A cue that something may be wrong, softer than a warning: an uncertain match (D301 §4).",
        ),
      ],
      name: "--color-caution",
      value: "#f7ce46",
    },
    { name: "--color-on-caution", value: "#1c1d22" },
    { name: "--color-irreversible", value: "#b91c1c" },
    { name: "--color-on-irreversible", value: "#ffffff" },
    {
      notes: [
        runOn(
          "Red only as words or an outline, for what ends something for others too (D740's colour roles).",
        ),
      ],
      name: "--color-irreversible-text",
      value: "#ff5a5f",
    },
    {
      notes: [
        boxed(
          "The edge of a field left wrong: a red, near the irreversible words' only by chance, and free to",
          "change apart from them (the owner, 2026-11-11).",
        ),
      ],
      name: "--color-invalid",
      value: "#ff4d4d",
    },
    {
      notes: [
        boxed(
          "What is live and reaches past this screen (D280, D740's colour roles): what is on in the status",
          "tray, a cast, a session's talk; a light blue, apart from the accent and both reds.",
        ),
      ],
      name: "--color-status",
      value: "#7cc8ff",
    },
    {
      notes: [runOn("Words and icons on the status blue (D281 §7's Talk button, on).")],
      name: "--color-on-status",
      value: "#04263d",
    },
    {
      notes: [
        boxed(
          "What is drawn over a film, whatever the page's own colours (D369): the film's black ground; the",
          "words and icons over it; a scrim along a bar of controls, strongest at the edge it fades from; a",
          "card over the film (Up next, a receiver's lines); and a control's ground there.",
        ),
      ],
      name: "--color-video-background",
      value: "#000000",
    },
    { name: "--color-on-video", value: "#ffffff" },
    { name: "--color-video-scrim", value: "rgb(0 0 0 / 85%)" },
    { name: "--color-video-card", value: "rgb(0 0 0 / 80%)" },
    { name: "--color-video-control", value: "rgb(255 255 255 / 12%)" },
    {
      notes: [
        runOn(
          "A television's focused control over a film: lighter than the rest, under the ring (D740's board 43).",
        ),
      ],
      name: "--color-video-control-focus",
      value: "rgb(255 255 255 / 30%)",
    },
    {
      notes: [
        runOn(
          "The line between the overlay's two groups of buttons, the film's and where and with whom (D740).",
        ),
      ],
      name: "--color-video-divider",
      value: "rgb(255 255 255 / 25%)",
    },
    {
      notes: [
        runOn(
          "Full screen's look (R59): the picture dimmed under the controls, a phone's more; the shades at its",
          "top and bottom, 85% black through 50% to clear; the scrub bar's solid track; the controls' shadow.",
        ),
      ],
      name: "--color-video-dim",
      value: "rgb(0 0 0 / 25%)",
    },
    { name: "--color-video-dim-phone", value: "rgb(0 0 0 / 40%)" },
    { name: "--color-video-shade", value: "rgb(0 0 0 / 85%)" },
    { name: "--color-video-shade-mid", value: "rgb(0 0 0 / 50%)" },
    { name: "--color-video-track", value: "#5a5a62" },
    { name: "--shadow-on-video", value: "drop-shadow(0 1px 3px rgb(0 0 0 / 60%))" },
    {
      notes: [
        runOn(
          "The check of what a person watched, white on the shade below (D370 §2: less intrusive than a colour).",
        ),
      ],
      name: "--color-watched",
      value: "#ffffff",
    },
    {
      notes: [
        runOn(
          "A small shade over a poster's art, under a cue or a progress bar, so it reads on any art.",
        ),
      ],
      name: "--color-art-shade",
      value: "rgb(0 0 0 / 55%)",
    },
    {
      notes: [
        runOn(
          "What dims the page behind a modal dialog; a drop-down dims it less, its screen kept in view.",
        ),
      ],
      name: "--color-backdrop",
      value: "rgb(0 0 0 / 65%)",
    },
    { name: "--color-backdrop-light", value: "rgb(0 0 0 / 35%)" },
    {
      notes: [
        runOn("The Talk button's level ring, the status blue (--color-status) seen through."),
      ],
      name: "--color-status-ring",
      value: "rgb(124 200 255 / 35%)",
    },
    { name: "--color-qr-background", value: "#ffffff" },
    {
      notes: [
        runOn(
          "Each person's colour in Watch Together, their slider's in the overlay's row (D440 §2), eight",
          "given in join order and kept for the session (D740), told apart on the dark ground and from the",
          "status blue and the coral accent; dark letters on each.",
        ),
      ],
      name: "--color-person-1",
      value: "#f6c445",
    },
    { name: "--color-person-2", value: "#8be28b" },
    { name: "--color-person-3", value: "#f08ad8" },
    { name: "--color-person-4", value: "#c79bff" },
    { name: "--color-person-5", value: "#5fd4cf" },
    { name: "--color-person-6", value: "#ffb26b" },
    { name: "--color-person-7", value: "#c5e46a" },
    { name: "--color-person-8", value: "#ff8fa3" },
    { name: "--color-on-person", value: "#111111" },
    { name: "--shadow-raised", value: "0 2px 8px rgb(0 0 0 / 45%)" },
    { name: "--shadow-card-hover", value: "0 6px 18px rgb(0 0 0 / 55%)" },
  ],
};
