// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import type { AddressAtHome } from "./address-at-home.ts";
import { SystemAddressAtHome } from "./system-address-at-home.tsx";
import {
  bodyField,
  enter,
  mount,
  refusal,
  servedBy,
  submit,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

async function shown(
  addressAtHome: AddressAtHome,
  answers: Answers = {},
  { heard = [], onChanged }: { heard?: Heard[]; onChanged?: () => void } = {},
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <SystemAddressAtHome addressAtHome={addressAtHome} onChanged={onChanged} />,
      servedBy(answers, heard),
    ),
  );
  return mounted.container;
}

it("shows the address at home and how the server knew it (D452 §3)", async () => {
  const expectations: readonly [AddressAtHome, string][] = [
    [
      { address: "", origin: "", isGuessDoubted: false },
      "does not know its address in your home yet",
    ],
    [
      {
        address: "192.168.1.20",
        origin: "learned",
        isGuessDoubted: false,
        learnedFrom: "Firefox on Linux",
        learnedOrSetAtMs: 1,
      },
      "Learned from Firefox on Linux",
    ],
    [
      {
        address: "192.168.1.21",
        origin: "set",
        isGuessDoubted: false,
        setByName: "karl",
        learnedOrSetAtMs: 1,
      },
      "Set by karl",
    ],
    [
      { address: "192.168.1.21", origin: "set", isGuessDoubted: false, learnedOrSetAtMs: 1 },
      "Set by an admin",
    ],
    [
      { address: "192.168.1.22", origin: "guessed", isGuessDoubted: false },
      "Guessed from the machine's own network",
    ],
  ];
  for (const [addressAtHome, words] of expectations) {
    const container = await shown(addressAtHome);
    expect(container.textContent).toContain(words);
    if (addressAtHome.address !== "") {
      expect(container.textContent).toContain(`reach the server at ${addressAtHome.address}.`);
    }
    // The System page is the address's one source, so the form is always offered (D462 §2).
    expect(container.querySelector("form")).not.toBeNull();
    mounted?.unmount();
    mounted = undefined;
  }
});

it("says beside a guess a browser at home contradicted that it may be wrong (D588 §2)", async () => {
  const doubted = await shown({
    address: "192.168.139.2",
    origin: "guessed",
    isGuessDoubted: true,
  });
  expect(doubted.textContent).toContain(
    "This may not be this machine's address: Docker may run in a VM. Set it here.",
  );
  mounted?.unmount();
  mounted = undefined;
  const undoubted = await shown({
    address: "192.168.1.22",
    origin: "guessed",
    isGuessDoubted: false,
  });
  expect(undoubted.textContent).not.toContain("This may not be this machine's address");
});

it("sets the address an admin types, and says in plain words why the server refused one (D452 §4)", async () => {
  const heard: Heard[] = [];
  let changes = 0;
  const container = await shown(
    { address: "", origin: "", isGuessDoubted: false },
    {
      "PUT /system/address-at-home": [
        refusal(409, "conflict"),
        refusal(400, "invalidRequest"),
        [204, undefined],
      ],
    },
    {
      heard,
      onChanged: () => {
        changes += 1;
      },
    },
  );
  const form = container.querySelector("form");
  await enter(container.querySelector("input"), " 192.168.1.20 ");
  await submit(form);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "keeps no address at home",
  );
  await submit(form);
  expect(container.querySelector('[role="alert"]')?.textContent).toContain(
    "not an address in a home network",
  );
  await submit(form);
  expect(heard.map((each) => each.methodAndPath)).toEqual([
    "PUT /system/address-at-home",
    "PUT /system/address-at-home",
    "PUT /system/address-at-home",
  ]);
  expect(heard.map((each) => bodyField(each, "address"))).toEqual([
    "192.168.1.20",
    "192.168.1.20",
    "192.168.1.20",
  ]);
  expect(changes).toBe(1);
  expect(container.querySelector('[role="alert"]')).toBeNull();
});

it("says at the field that the address is missing and sends nothing, its button never disabled (D538 rule 14)", async () => {
  const heard: Heard[] = [];
  const container = await shown({ address: "", origin: "", isGuessDoubted: false }, {}, { heard });
  expect(container.querySelector('button[type="submit"]')?.hasAttribute("disabled")).toBe(false);
  await submit(container.querySelector("form"));
  expect(container.querySelector(".field__error")?.textContent).toBe("Enter address");
  expect(document.activeElement).toBe(container.querySelector("input"));
  expect(heard).toEqual([]);
});

it("folds the form to change a known address, and opens it while none is known (D834 §5)", async () => {
  const known = await shown({ address: "192.168.1.22", origin: "guessed", isGuessDoubted: false });
  expect(known.querySelector("details")?.open).toBe(false);
  expect(known.querySelector("details form")).not.toBeNull();
  mounted?.unmount();
  mounted = undefined;
  const unknown = await shown({ address: "", origin: "", isGuessDoubted: false });
  expect(unknown.querySelector("details")?.open).toBe(true);
});
