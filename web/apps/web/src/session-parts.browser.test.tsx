// SPDX-License-Identifier: MPL-2.0

/**
 * The session's chips, the hand-over's note and the pad's buttons (R13, R33, R34, R43), as a real
 * browser lays them out and as a mouse, a finger, a keyboard and a remote press them, at a phone's,
 * a laptop's and a television's width: each pressed over 44 px at least (ui.md rule 2), however
 * small it is drawn.
 */

import "./i18n.ts";
import "./tokens.css";
import "./base.css";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { CastHandOverNote } from "./cast-hand-over-note.tsx";
import type { HandOverPhase } from "./player-hand-over-phase.ts";
import { IconButton } from "./icon-button.tsx";
import { PlayIcon } from "./player-icons.tsx";
import { SessionChip } from "./session-chip.tsx";
import { anyButton, mount, type Mounted } from "./test-dom.tsx";

const widths = [360, 1280, 1920] as const;
const ways = ["mouse", "touch", "keyboard", "remote"] as const;
type Way = (typeof ways)[number];

/** The least press area of a control, each way (ui.md rule 2). */
const leastPress = 44;

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** Presses button the way given: a click, a tap, Enter, or a remote's OK (Enter alone). */
async function press(button: HTMLElement, way: Way): Promise<void> {
  if (way === "mouse") {
    await userEvent.click(button);
    return;
  }
  if (way === "touch") {
    button.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch" }));
    button.focus();
    button.click();
    return;
  }
  // A key first, so the focus that follows shows as a key's; then the click an Enter makes, which
  // Firefox now and then drops when sent as a key (idiosyncrasies.md).
  await userEvent.keyboard("{Shift}");
  button.focus();
  button.click();
}

/** The chips, both sizes, each writing its name down when pressed. */
function Chips(props: { readonly pressed: string[] }): JSX.Element {
  const note = (what: string) => () => {
    props.pressed.push(what);
  };
  return (
    <div>
      <SessionChip state={{ kind: "output", output: { where: "here" } }} onPress={note("output")} />
      <SessionChip
        state={{ kind: "company", company: { who: "with", count: 2 } }}
        onPress={note("company")}
      />
      <SessionChip
        state={{ kind: "output", output: { where: "another", screen: "Den TV" } }}
        isCompact
        onPress={note("output compact")}
      />
      <SessionChip
        state={{ kind: "company", company: { who: "alone" } }}
        isCompact
        onPress={note("company compact")}
      />
    </div>
  );
}

/** Each note, its buttons writing their names down when pressed. */
function Notes(props: { readonly pressed: string[] }): JSX.Element {
  const note = (what: string) => () => {
    props.pressed.push(what);
  };
  const phases: readonly HandOverPhase[] = [
    { phase: "waiting", screen: "Den TV", leftMs: 24_000, sentFromPositionMs: 2_712_000 },
    { phase: "noAnswer", screen: "Den TV" },
  ];
  return (
    <div>
      {phases.map((state) => (
        <CastHandOverNote
          key={state.phase}
          state={state}
          onCancel={note("cancel")}
          onTryAgain={note("try again")}
          onPickAnother={note("pick another")}
        />
      ))}
    </div>
  );
}

function buttonsIn(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(anyButton)];
}

describe.each(widths)("the session's parts at %ipx", (width) => {
  it.each(ways)("each chip and each of the note's buttons takes a press by %s", async (way) => {
    await page.viewport(width, 800);
    const pressed: string[] = [];
    mounted = await mount(
      <>
        <Chips pressed={pressed} />
        <Notes pressed={pressed} />
      </>,
    );
    for (const button of buttonsIn(mounted.container)) {
      await press(button, way);
    }
    expect(pressed).toEqual([
      "output",
      "company",
      "output compact",
      "company compact",
      "cancel",
      "pick another",
      "try again",
    ]);
  });

  it("a keyboard meets every control by Tab in reading order, its ring showing", async () => {
    await page.viewport(width, 800);
    mounted = await mount(
      <>
        <Chips pressed={[]} />
        <Notes pressed={[]} />
      </>,
    );
    const buttons = buttonsIn(mounted.container);
    document.body.focus();
    for (const button of buttons) {
      await userEvent.keyboard("{Tab}");
      expect(document.activeElement).toBe(button);
      const style = getComputedStyle(button);
      expect(style.outlineStyle !== "none" || style.boxShadow !== "none").toBe(true);
    }
  });

  it("presses every chip, note button and pad button over 44 px at least", async () => {
    await page.viewport(width, 800);
    mounted = await mount(
      <>
        <Chips pressed={[]} />
        <Notes pressed={[]} />
        <IconButton size="pad" label="Next" icon={<PlayIcon />} onClick={() => undefined} />
        <IconButton size="padPlay" label="Play" icon={<PlayIcon />} onClick={() => undefined} />
      </>,
    );
    const small = buttonsIn(mounted.container)
      .map((button) => ({
        name: button.getAttribute("aria-label") ?? button.textContent,
        box: button.getBoundingClientRect(),
      }))
      .filter(({ box }) => box.width < leastPress - 0.5 || box.height < leastPress - 0.5)
      .map(({ name }) => name);
    expect(small).toEqual([]);
  });

  it("draws the phone's chip smaller than the computer's, inside the same press area", async () => {
    await page.viewport(width, 800);
    mounted = await mount(<Chips pressed={[]} />);
    const faces = [...mounted.container.querySelectorAll(".session-chip__face")].map(
      (face) => face.getBoundingClientRect().height,
    );
    expect(faces[0]).toBeCloseTo(36, 0);
    expect(faces[2]).toBeCloseTo(30, 0);
  });
});

// The owner, 2026-12-20: "The pill for casting and watch together should always have an outline so
// that it looks interactable. When playing locally on-device, make it grey. It can still highlight
// white when focus moves to it."
describe("the pill's edge", () => {
  it("edges the unlit pill in grey, its words grey, both white as the focus comes to it", async () => {
    mounted = await mount(
      <SessionChip
        state={{ kind: "output", output: { where: "here" } }}
        onPress={() => undefined}
      />,
    );
    const pill = buttonsIn(mounted.container)[0];
    const face = mounted.container.querySelector(".session-chip__face");
    if (pill === undefined || face === null) {
      throw new Error("no pill drawn");
    }
    const edge = (): string => getComputedStyle(face).borderTopColor;
    expect(edge()).toBe("rgb(118, 118, 127)"); // --color-control-edge
    expect(getComputedStyle(pill).color).toBe("rgb(163, 163, 173)"); // --color-muted
    // Its words alone inside the edge: no dot before them (the owner, 2026-12-20).
    expect([...face.children].map((part) => part.className)).toEqual(["session-chip__label"]);
    document.body.focus();
    await userEvent.keyboard("{Tab}");
    expect(document.activeElement).toBe(pill);
    expect(edge()).toBe("rgb(243, 238, 228)"); // --color-text
    expect(getComputedStyle(pill).color).toBe("rgb(243, 238, 228)");
  });
});
