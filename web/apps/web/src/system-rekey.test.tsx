// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it, vi } from "vitest";

import { ChangeKey } from "./system-rekey.tsx";
import {
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Answer,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const button = "Change this server's key";

/** The discovery's refusal of a change of key, as the server says it: providerError, why in reason. */
function providerRefusal(status: number, reason: string): Answer {
  return [
    status,
    {
      error: {
        code: "providerError",
        message: "a note for developers",
        detail: { reason },
        failedHop: "provider",
      },
    },
  ];
}

/** Mounts the change of key served by answer, and opens its confirm. */
async function mountAndAsk(
  answer: Answer,
  heard: Heard[],
  onChanged = vi.fn(),
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <ChangeKey onChanged={onChanged} />,
      servedBy({ "POST /system/discovery/rekey": answer }, heard),
    ),
  );
  await click(buttonWithText(mounted.container, button));
  return mounted.container;
}

/** The confirm open now, if one is. */
function confirmShown(): HTMLElement | null {
  return document.querySelector<HTMLElement>('dialog[role="alertdialog"]');
}

it("says what the change does under its button, and asks first in the owner's words (D618 §1)", async () => {
  const heard: Heard[] = [];
  const onChanged = vi.fn();
  const container = await mountAndAsk([204, undefined], heard, onChanged);
  expect(container.textContent).toContain(
    "Makes a new identity key for this server and moves its address to it. Devices that know this server follow the change on their next visit. Do this if you think the key was copied.",
  );
  const asked = confirmShown();
  expect(asked?.textContent).toContain("Change the key?");
  expect(asked?.textContent).toContain("This can't be undone: the old key stops working at once.");
  expect(
    [...(asked?.querySelectorAll(".modal-dialog__foot button") ?? [])].map((b) => b.textContent),
  ).toEqual(["Cancel", "Change key"]);
  expect(heard).toEqual([]);
  await click(buttonWithText(asked ?? document.body, "Change key"));
  await settleUntil(() => onChanged.mock.calls.length > 0);
  expect(heard.map((each) => each.methodAndPath)).toEqual(["POST /system/discovery/rekey"]);
});

it.each([
  [
    "a discovery that does not take a change",
    providerRefusal(503, "notSupported"),
    "Your discovery service doesn't support changing keys yet. The server keeps its key.",
  ],
  [
    "a discovery that refused it",
    providerRefusal(503, "refused"),
    "The discovery service refused the change. The server keeps its key.",
  ],
  [
    "a change that did not reach the discovery",
    providerRefusal(502, "unavailable"),
    "The change didn't reach the discovery service. Try again.",
  ],
])("says so of %s, in the owner's words (D618 §1)", async (_, answer, words) => {
  const heard: Heard[] = [];
  const onChanged = vi.fn();
  const container = await mountAndAsk(answer, heard, onChanged);
  await click(buttonWithText(confirmShown() ?? document.body, "Change key"));
  await settleUntil(() => container.querySelector('[role="alert"]') !== null);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(words);
  expect(onChanged).not.toHaveBeenCalled();
});

it("says a refusal of this server in its own words, not the discovery's", async () => {
  const container = await mountAndAsk(refusal(403, "forbidden"), []);
  await click(buttonWithText(confirmShown() ?? document.body, "Change key"));
  await settleUntil(() => container.querySelector('[role="alert"]') !== null);
  expect(container.querySelector('[role="alert"]')?.textContent).not.toContain("discovery service");
});
