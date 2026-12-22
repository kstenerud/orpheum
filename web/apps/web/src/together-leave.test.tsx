// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { LeaveButton } from "./together-leave.tsx";
import {
  buttonWithText,
  click,
  fire,
  mount,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A guest's Leave, its press's requests heard, and how many times the page was told they left. */
async function leaveButton(): Promise<{
  readonly heard: Heard[];
  readonly left: string[];
  readonly button: HTMLElement;
}> {
  const heard: Heard[] = [];
  const left: string[] = [];
  mounted = await mount(
    withServices(
      <LeaveButton
        membership={{ sessionId: 1, credential: "viewer-credential" }}
        onLeft={(reason) => {
          left.push(reason);
        }}
      />,
      servedBy({ "POST /together/leave": [204, undefined] }, heard),
    ),
  );
  const button = buttonWithText(mounted.container, "Leave");
  if (button === undefined) {
    throw new Error("no Leave");
  }
  return { heard, left, button };
}

/** The question shown, if any. */
function question(): HTMLElement | null {
  return document.querySelector<HTMLElement>("dialog[open]");
}

describe("a guest's Leave, asked first (P18, P19)", () => {
  it("sends nothing when pressed, asks the question, and leaves by the question's red Leave", async () => {
    const { heard, left, button } = await leaveButton();
    expect(button.className).toBe("irreversible-outline");
    await click(button);
    expect(heard).toEqual([]);
    const asked = question();
    expect(asked?.textContent).toContain("Leave Watch Together?");
    expect(asked?.textContent).toContain("You can't undo this. The others keep watching.");
    const confirm = asked === null ? undefined : buttonWithText(asked, "Leave");
    expect(confirm?.className).toBe("irreversible");
    await click(confirm);
    expect(heard.map((each) => each.methodAndPath)).toEqual(["POST /together/leave"]);
    expect(left).toEqual(["left"]);
  });

  it("changes nothing by Keep watching", async () => {
    const { heard, left, button } = await leaveButton();
    await click(button);
    const asked = question();
    await click(asked === null ? undefined : buttonWithText(asked, "Keep watching"));
    expect(question()).toBeNull();
    expect(heard).toEqual([]);
    expect(left).toEqual([]);
  });

  it("changes nothing by Escape", async () => {
    const { heard, left, button } = await leaveButton();
    await click(button);
    await fire(question(), new Event("cancel", { cancelable: true }));
    expect(question()).toBeNull();
    expect(heard).toEqual([]);
    expect(left).toEqual([]);
  });
});
