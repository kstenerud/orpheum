// SPDX-License-Identifier: MPL-2.0

/**
 * A chooser in a menu's list, drawn in a real browser: its name at the row's start and its button at
 * the row's end, as a stepper's are, so 🔊's Dynamic range lines up with Sound timing's (the owner,
 * 2026-12-22).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";

import { afterEach, describe, expect, it } from "vitest";

import { ListBox, ListEntry } from "./list-box.tsx";
import { ValueChooser } from "./route-chooser.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The box of the element selector names in the mounted tree, which must be drawn. */
function boxOf(selector: string): DOMRect {
  const found = mounted?.container.querySelector(selector);
  if (found === null || found === undefined) {
    throw new Error(`no ${selector}`);
  }
  return found.getBoundingClientRect();
}

describe("a chooser in a menu's list", () => {
  it("has its name at the row's start and its button at the row's end", async () => {
    mounted = await mount(
      <main style={{ inlineSize: "360px" }}>
        <ListBox isFromItsTop>
          <ListEntry>
            <ValueChooser
              fieldLabel="Dynamic range"
              choices={[
                { value: "full", label: "Full range" },
                { value: "night", label: "Night mode" },
              ]}
              current="full"
              onChoose={() => undefined}
            />
          </ListEntry>
        </ListBox>
      </main>,
    );
    const row = boxOf(".list-box__entry");
    const name = boxOf(".route-chooser__field");
    const button = boxOf(".route-chooser__button");
    expect(Math.abs(name.left - row.left)).toBeLessThanOrEqual(1);
    expect(Math.abs(row.right - button.right)).toBeLessThanOrEqual(1);
  });
});
