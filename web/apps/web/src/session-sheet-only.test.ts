// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

/** Every source file of the app, as text, tests left out, by its path. */
// Untyped at the call: vitest keeps no cached transform of a file holding "import.meta.glob(", whose
// matches change as files come and go (2026-10-26; glob-cache.test.ts).
const sources: Record<string, string> = import.meta.glob(
  ["./**/*.{ts,tsx}", "!./**/*.test.{ts,tsx}"],
  {
    query: "?raw",
    import: "default",
    eager: true,
  },
);

/** The sources that draw the component named, as `<Name` in JSX. */
function drawersOf(name: string): string[] {
  const drawn = new RegExp(`<${name}[\\s/>]`, "u");
  return Object.keys(sources)
    .filter((path) => drawn.test(sources[path] ?? ""))
    .sort();
}

// The session sheet (session-sheet.tsx) is the one place to choose a screen or manage who watches
// (D752 §4); the copies of its parts the revamp removes are not drawn anywhere else (components.md,
// "Copies to remove").
describe("the session sheet's parts, drawn once", () => {
  it("has one invite: making a link and the link to pass on are drawn by InviteInline alone", () => {
    expect([drawersOf("MakeLinkInline"), drawersOf("IssuedLink")]).toEqual([
      ["./together-invite.tsx"],
      ["./together-invite.tsx"],
    ]);
  });

  it("chooses a screen in the sheet alone: no Cast dialog, the screens drawn by its Playing on", () => {
    expect([drawersOf("CastDialog"), drawersOf("PlayingOn"), drawersOf("CastTargets")]).toEqual([
      [],
      ["./session-sheet.tsx"],
      ["./cast-dialog.tsx"],
    ]);
  });
});
