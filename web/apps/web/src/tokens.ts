// SPDX-License-Identifier: MPL-2.0

/**
 * The design tokens as data: every colour, size, duration, layer, easing and focus effect, the one
 * source of truth for them. `tokens-css.ts` writes `tokens.css` from it (`write-tokens-css.ts`;
 * `tokens-css.test.ts` fails while the two differ), and a native theme can import the same values
 * (audit-client-2026-12-30.md §2.3, recommendation (c)). Edit a token here, never in tokens.css.
 *
 * Its colours are tokens-colour.ts's, its shapes token-sheet.ts's. Each value is CSS as tokens.css
 * writes it, `var(--…)` and `calc(…)` included; each note is the comment tokens.css carries above
 * it. The sheet keeps tokens.css's order, its runs a blank line apart, and its rules beyond
 * `:root`: the overrides by form factor, window width, forced colours and reduced motion, and the
 * focus ring's own rule.
 */

import { boxed, runOn, type Sheet } from "./token-sheet.ts";
import { colourTokens } from "./tokens-colour.ts";

export const tokenSheet: Sheet = {
  notes: [
    boxed(
      "Design tokens: every colour, size and focus effect is a custom property here, so a theme",
      "restyles by overriding properties, never by overriding component rules (D138 §4).",
      "",
      "Focus only adds (D189): a two-colour ring (light outside, dark inside, WCAG C40), a lift and",
      "at most a modest scale. Nothing here may darken, dim or cover the focused element.",
    ),
  ],
  blocks: [
    {
      rules: [
        {
          selectors: [":root"],
          runs: [
            colourTokens,
            {
              group: "type",
              declarations: [
                {
                  notes: [
                    runOn(
                      "The system's own typeface (owner, 2026-10-06): native everywhere, every script it has.",
                    ),
                  ],
                  name: "--font-body",
                  value: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
                },
                {
                  name: "--font-mono",
                  value: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
                },
                {
                  notes: [
                    runOn(
                      "The name under an icon of the navigation's rail (D722 §2): the smallest text the app draws.",
                    ),
                  ],
                  name: "--font-size-rail-label",
                  value: "0.75rem",
                },
                { name: "--font-size-small", value: "0.875rem" },
                { name: "--font-size-body", value: "1rem" },
                { name: "--font-size-h3", value: "1.0625rem" },
                { name: "--font-size-h2", value: "1.25rem" },
                { name: "--font-size-h1", value: "1.75rem" },
                { name: "--font-size-title", value: "1.25rem" },
                { name: "--font-weight-strong", value: "600" },
                { name: "--font-weight-title", value: "700" },
                { name: "--line-height-body", value: "1.5" },
                { name: "--line-height-heading", value: "1.2" },
              ],
            },
            {
              group: "space",
              declarations: [
                {
                  notes: [
                    runOn(
                      "One spacing ramp on a 4-pixel base; the page's side margin steps with the window.",
                    ),
                  ],
                  name: "--space-1",
                  value: "0.25rem",
                },
                { name: "--space-2", value: "0.5rem" },
                { name: "--space-3", value: "0.75rem" },
                { name: "--space-4", value: "1rem" },
                { name: "--space-5", value: "1.5rem" },
                { name: "--space-6", value: "2rem" },
                { name: "--space-7", value: "3rem" },
                { name: "--space-page", value: "var(--space-4)" },
                {
                  notes: [
                    runOn(
                      "The page's room at its right and above it: as at its left, and the shell's own above, but on a",
                      "television, where they follow the set's margins (app-shell.css, D814).",
                    ),
                  ],
                  name: "--space-page-end",
                  value: "var(--space-page)",
                },
                { name: "--space-page-top", value: "var(--space-4)" },
              ],
            },
            {
              group: "radius",
              declarations: [
                {
                  notes: [
                    runOn("Slightly rounded (owner, 2026-10-06): one radius per kind of thing."),
                  ],
                  name: "--radius-card",
                  value: "6px",
                },
                { name: "--radius-control", value: "4px" },
                { name: "--radius-pill", value: "999px" },
              ],
            },
            {
              group: "control",
              declarations: [
                {
                  notes: [runOn("A control is at least a fingertip tall (44 pixels).")],
                  name: "--size-control",
                  value: "2.75rem",
                },
              ],
            },
            {
              group: "player",
              declarations: [
                {
                  notes: [
                    boxed(
                      "The player's controls (the UI revamp's components.md, the owner's values): each surface's button,",
                      "its icon drawn bare (no ground behind it), and its pause. Where a drawn size is under 44 px the",
                      "press area is still --size-control (ui.md rule 2).",
                    ),
                  ],
                  name: "--size-bar-button",
                  value: "2.75rem",
                },
                { name: "--size-bar-icon", value: "1.5rem" },
                { name: "--size-bar-play", value: "3rem" },
                { name: "--size-phone-bar-button", value: "2.25rem" },
                { name: "--size-phone-bar-icon", value: "1.25rem" },
                { name: "--size-pad-button", value: "3rem" },
                { name: "--size-pad-icon", value: "1.875rem" },
                { name: "--size-pad-play", value: "3.75rem" },
                { name: "--size-back-button", value: "2.5rem" },
                { name: "--size-back-icon", value: "1.5rem" },
                {
                  notes: [
                    runOn(
                      "A session's chip (SessionChip): a computer's, and a phone's drawn inside its 44 px press area.",
                    ),
                  ],
                  name: "--size-chip",
                  value: "2.25rem",
                },
                { name: "--size-chip-phone", value: "1.875rem" },
                {
                  notes: [
                    runOn(
                      "The bar under the player: a computer's playing, a phone's film row over its controls, either idle.",
                    ),
                  ],
                  name: "--size-bar-desktop",
                  value: "4rem",
                },
                { name: "--size-bar-phone-film", value: "3.5rem" },
                { name: "--size-bar-idle", value: "3rem" },
              ],
            },
            {
              group: "full-screen",
              declarations: [
                {
                  notes: [
                    boxed(
                      "Full screen, the bar over the picture (R59): the dim over the whole picture while the controls",
                      "show; the shades' heights, a gradient from 85 % black at the edge through 50 % to clear; the",
                      "shadow under bare icons and words; the timeline's unplayed track, solid.",
                    ),
                  ],
                  name: "--color-full-screen-dim-phone",
                  value: "rgb(0 0 0 / 40%)",
                },
                { name: "--color-full-screen-dim-desktop", value: "rgb(0 0 0 / 25%)" },
                { name: "--size-shade-top-phone", value: "8.125rem" },
                { name: "--size-shade-top-desktop", value: "10rem" },
                { name: "--size-shade-bottom-phone", value: "10rem" },
                { name: "--size-shade-bottom-desktop", value: "12.5rem" },
                {
                  name: "--shade-over-picture",
                  value: "rgb(0 0 0 / 85%), rgb(0 0 0 / 50%), rgb(0 0 0 / 0%)",
                },
                { name: "--shadow-over-picture", value: "0 1px 3px rgb(0 0 0 / 60%)" },
                { name: "--color-track-unplayed", value: "#5a5a62" },
              ],
            },
            {
              group: "film",
              declarations: [
                {
                  notes: [
                    runOn(
                      "The least a film's box is squeezed to where its page fits the screen (play.css).",
                    ),
                  ],
                  name: "--size-film-least",
                  value: "7.5rem",
                },
                { name: "--size-poster-min", value: "6.75rem" },
              ],
            },
            {
              group: "poster-and-page",
              declarations: [
                {
                  notes: [
                    runOn(
                      "A poster's width (magnification.ts sets it on the root, from this device's posters a row), and",
                      "the text under it: a tenth of the width, never under the device's own size nor over its most.",
                      "Where posters are narrower than the device's own count makes them, the own size shrinks with",
                      "them, by its share of the width, down to a least: a television sets the three, so its text",
                      "shrinks from eight posters a row on (the owner, 2026-12-13).",
                    ),
                  ],
                  name: "--poster-width",
                  value: "var(--size-poster-min)",
                },
                { name: "--poster-caption-least", value: "0.75rem" },
                { name: "--poster-caption-own", value: "0.75rem" },
                { name: "--poster-caption-most", value: "1.125rem" },
                { name: "--poster-caption-share", value: "0.1" },
                {
                  name: "--font-size-poster-caption",
                  value:
                    "min(var(--poster-caption-most), max(calc(var(--poster-width) * 0.1), clamp(var(--poster-caption-least), calc(var(--poster-width) * var(--poster-caption-share)), var(--poster-caption-own))))",
                },
                { name: "--size-reading", value: "42rem" },
                {
                  notes: [
                    boxed(
                      "A page's widest, its gutter included (Page, page.tsx; D538 §1): wider than this, a page's lines",
                      "stop and it sits in the window's middle. A part takes its narrow form under 36rem of its own",
                      "container, written in each @container query as a length, since a query reads no custom property.",
                    ),
                  ],
                  name: "--size-page",
                  value: "72rem",
                },
              ],
            },
            {
              group: "screen-edge-and-navigation",
              declarations: [
                {
                  notes: [
                    boxed(
                      'The room at each edge of the screen that no pop-up covers (the owner, 2026-11-03: "a (very',
                      "small) margin at the edge of the screen that popups aren't allowed to cover\"): a little, and the",
                      "device's own safe area beside it, a notch's or a rounded corner's. Placement (popover.tsx) and a",
                      "pop-up's largest size (popover.css) both keep it. On a television, a set's margin where it is",
                      "more (display-calibration.ts, D814 C19).",
                    ),
                  ],
                  name: "--screen-edge-room",
                  value: "0.5rem",
                },
                {
                  name: "--screen-edge-room-top",
                  value:
                    "max(calc(var(--screen-edge-room) + env(safe-area-inset-top, 0px)), var(--display-margin-top, 0px))",
                },
                {
                  name: "--screen-edge-room-right",
                  value:
                    "max(calc(var(--screen-edge-room) + env(safe-area-inset-right, 0px)), var(--display-margin-right, 0px))",
                },
                {
                  name: "--screen-edge-room-bottom",
                  value:
                    "max(calc(var(--screen-edge-room) + env(safe-area-inset-bottom, 0px)), var(--display-margin-bottom, 0px))",
                },
                {
                  name: "--screen-edge-room-left",
                  value:
                    "max(calc(var(--screen-edge-room) + env(safe-area-inset-left, 0px)), var(--display-margin-left, 0px))",
                },
                {
                  notes: [
                    boxed(
                      "A menu's or a pop-up's width (D408 §7, D538): sized to what it holds between these, its longest",
                      "entry wrapping past the widest; the room above wins over both, on a screen too narrow for them.",
                    ),
                    runOn(
                      "The navigation's rail and its open panel (navigation-rail.css, D722 §1): 76 px and 280 px. The",
                      "rail's is also what the content stands clear of, and magnification.ts takes off a row's room.",
                    ),
                  ],
                  name: "--navigation-rail-width",
                  value: "4.75rem",
                },
                { name: "--navigation-panel-width", value: "17.5rem" },
                {
                  notes: [
                    runOn(
                      "The rail's open panel alone, 208 px: its widest ordinary part, the wordmark at its head, which",
                      "starts where the icons do, with about as much room after it as the icons have before them",
                      '(the owner, 2026-12-15: "the expanded rail can be made thinner"). The list of libraries keeps',
                      "the panel's width above, for its names and its moves. A phone's panel is the same (the owner,",
                      '2026-12-15: "the same rail widget as the desktop").',
                    ),
                  ],
                  name: "--navigation-rail-panel-width",
                  value: "13rem",
                },
                {
                  notes: [
                    runOn(
                      "A phone's bar of tabs (navigation-tabs.css, D722 §1): 72 px, over the room the phone keeps at",
                      "its bottom edge.",
                    ),
                  ],
                  name: "--navigation-tabs-height",
                  value: "4.5rem",
                },
                { name: "--popover-narrowest", value: "16rem" },
                { name: "--popover-widest", value: "24rem" },
              ],
            },
            {
              group: "motion",
              declarations: [
                {
                  notes: [
                    boxed(
                      "Motion (interface rule 11, D538): how long a change takes, quick for hover and focus, normal for",
                      "a pop-up opening, slow for a sheet rising, spin for one turn of a spinner, which turns while",
                      "something works; and how it moves, the standard easing for what comes in and the exit's for what",
                      "goes. Reduced motion zeroes every duration (below), a spinner's too: it stands still. Linger",
                      "and settle are apart, named by their role: how long a note over the picture lingers as it fades",
                      "away from its first moment, and the easing that settles it, quickly then slowly, as the pause",
                      "mark does (D701 §2). It moves nothing, so",
                      "reduced motion leaves it be, and its user keeps its length over the zeroing there.",
                    ),
                  ],
                  name: "--duration-quick",
                  value: "120ms",
                },
                { name: "--duration-normal", value: "200ms" },
                { name: "--duration-slow", value: "320ms" },
                { name: "--duration-spin", value: "1s" },
                { name: "--duration-linger", value: "1000ms" },
                { name: "--easing-standard", value: "cubic-bezier(0.2, 0, 0, 1)" },
                { name: "--easing-exit", value: "cubic-bezier(0.3, 0, 1, 1)" },
                { name: "--easing-settle", value: "cubic-bezier(0.33, 1, 0.68, 1)" },
                {
                  notes: [
                    boxed(
                      "How long a sign waits before it shows that nothing vouches for it now (icon-button.css's",
                      "as-last-heard), so a connection back within it never flickers it. A wait, not motion: reduced",
                      "motion keeps it.",
                    ),
                  ],
                  name: "--delay-as-last-heard",
                  value: "1s",
                },
              ],
            },
            {
              group: "layer",
              declarations: [
                {
                  notes: [
                    boxed(
                      "What lies over what (interface rule 11, D538): every z-index is one of these, never a number of",
                      "its own (layer-tokens.test.ts). Page content, then the bars that stay in view, the player's",
                      "overlay and what lies over a film in its order (a note, an offer, a receiver's prompt, the",
                      "connection's alert), then pop-ups, dialogs and brief notes over everything. Beneath is a",
                      "section's own backdrop, drawn under the rest of that section; raised is a focused control lying",
                      "over its neighbours within one part, so their edges never cover its ring. A pop-up and a dialog are the",
                      "browser's own top layer as well, over every number.",
                    ),
                  ],
                  name: "--layer-beneath",
                  value: "-1",
                },
                { name: "--layer-base", value: "0" },
                { name: "--layer-raised", value: "1" },
                { name: "--layer-sticky", value: "100" },
                { name: "--layer-overlay", value: "200" },
                { name: "--layer-video-note", value: "210" },
                { name: "--layer-video-offer", value: "220" },
                { name: "--layer-video-prompt", value: "230" },
                { name: "--layer-video-alert", value: "240" },
                { name: "--layer-popup", value: "300" },
                { name: "--layer-dialog", value: "400" },
                { name: "--layer-toast", value: "500" },
              ],
            },
            {
              group: "focus-ring",
              declarations: [
                { name: "--focus-ring-outer-color", value: "#ffffff" },
                { name: "--focus-ring-inner-color", value: "#0b0b0f" },
                { name: "--focus-ring-width", value: "3px" },
                {
                  notes: [
                    boxed(
                      "How far the focus ring reaches outside the focused element: what a row that scrolls sideways,",
                      "which clips whatever leaves its box, keeps around its contents so a remote's focus is seen whole.",
                    ),
                  ],
                  name: "--focus-ring-room",
                  value: "calc(var(--focus-ring-width) * 2)",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      rules: [
        {
          selectors: [':root:where(:not([data-form="phone"]))'],
          runs: [
            {
              group: "not-phone",
              declarations: [
                { name: "--space-page", value: "var(--space-5)" },
                {
                  notes: [
                    runOn(
                      "Six posters across Silk's 960-pixel page on a Fire TV, as Continue Watching showed them",
                      "(the owner, 2026-10-25: five were too big).",
                    ),
                  ],
                  name: "--size-poster-min",
                  value: "8.5rem",
                },
                { name: "--font-size-h1", value: "2rem" },
              ],
            },
          ],
        },
      ],
    },
    {
      media: "(min-width: 1200px)",
      rules: [
        {
          selectors: [":root"],
          runs: [
            {
              group: "wide-window",
              declarations: [
                { name: "--space-page", value: "var(--space-6)" },
                { name: "--size-poster-min", value: "10.5rem" },
              ],
            },
          ],
        },
      ],
    },
    {
      rules: [
        {
          selectors: [":focus-visible"],
          runs: [
            {
              group: "focus-ring",
              declarations: [
                {
                  name: "outline",
                  value: "var(--focus-ring-width) solid var(--focus-ring-inner-color)",
                },
                { name: "outline-offset", value: "0" },
                {
                  name: "box-shadow",
                  value: "0 0 0 calc(var(--focus-ring-width) * 2) var(--focus-ring-outer-color)",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      notes: [
        runOn(
          "Forced colours draw no shadow, so there the ring is its outline alone, in the colour the person's",
          "system marks what is chosen with (focus-ring-contrast.test.ts).",
        ),
      ],
      media: "(forced-colors: active)",
      rules: [
        {
          selectors: [":root"],
          runs: [
            {
              group: "forced-colours",
              declarations: [{ name: "--focus-ring-inner-color", value: "Highlight" }],
            },
          ],
        },
      ],
    },
    {
      media: "(prefers-reduced-motion: reduce)",
      rules: [
        {
          selectors: [":root"],
          runs: [
            {
              group: "reduced-motion",
              declarations: [
                { name: "--duration-quick", value: "0ms" },
                { name: "--duration-normal", value: "0ms" },
                { name: "--duration-slow", value: "0ms" },
                { name: "--duration-spin", value: "0ms" },
              ],
            },
          ],
        },
        {
          selectors: ["*", "*::before", "*::after"],
          runs: [
            {
              group: "reduced-motion",
              declarations: [
                { name: "transition-duration", value: "0s !important" },
                { name: "animation-duration", value: "0s !important" },
              ],
            },
          ],
        },
      ],
    },
  ],
};
