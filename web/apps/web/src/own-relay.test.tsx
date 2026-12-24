// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { Network } from "./network.tsx";
import { OwnRelaySection } from "./own-relay.tsx";
import {
  bodyField,
  buttonWithText,
  click,
  enter,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { networkPageReads } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const none = {
  isPaired: false,
  pairedAtMs: 0,
  test: "untested",
  testedAtMs: 0,
  isHandedOut: false,
};
const paired = {
  isPaired: true,
  address: "203.0.113.9:443",
  fingerprint: "abcd-efgh",
  pairedAtMs: Date.UTC(2026, 11, 1, 20, 0),
  test: "untested",
  testedAtMs: 0,
  isHandedOut: false,
};

async function mountRelay(
  answers: Parameters<typeof servedBy>[0],
  heard: Heard[] = [],
): Promise<Mounted> {
  mounted = await mount(withServices(<OwnRelaySection />, servedBy(answers, heard)));
  return mounted;
}

/** GET /system/discovery on a server linked to no discovery. */
const noDiscovery = {
  issuer: "",
  published: [],
  probe: [],
  claimExpiresAtMs: 0,
  lastHeartbeatAtMs: 0,
  portMapping: { isWanted: false, checkedAtMs: 0, mappings: [], problems: [] },
};

/** The input the label labelled label names. */
function inputLabelled(shown: Mounted, label: string): HTMLInputElement | null {
  const named = [...shown.container.querySelectorAll("label")].find((each) =>
    each.textContent.startsWith(label),
  );
  const input = named === undefined ? null : document.getElementById(named.htmlFor);
  return input instanceof HTMLInputElement ? input : null;
}

const pairButton = (shown: Mounted): HTMLElement | undefined =>
  buttonWithText(shown.container, "Pair");

// The household relay plan's §5: the admin pairs the household's own relay on the Network page by
// its address and the code it printed, and sees where it stands; a failing relay is said in words.
describe("Your own relay", () => {
  it("pairs by the address and the code, then shows the relay paired and not yet tested", async () => {
    const heard: Heard[] = [];
    const shown = await mountRelay(
      {
        "GET /system/own-relay": [
          [200, none],
          [200, paired],
        ],
        "POST /system/own-relay": [200, paired],
      },
      heard,
    );
    await settleUntil(() => pairButton(shown) !== undefined);
    expect(shown.container.textContent).toContain("No relay is paired.");
    await enter(inputLabelled(shown, "Relay's address"), " 203.0.113.9 ");
    await enter(inputLabelled(shown, "Pairing code"), "ABCD-EFGH-JKMN-PQRS");
    await click(pairButton(shown));
    await settleUntil(() => shown.container.textContent.includes("Paired with the relay at"));
    const post = heard.find((each) => each.methodAndPath === "POST /system/own-relay");
    expect(post === undefined ? undefined : bodyField(post, "address")).toBe("203.0.113.9");
    expect(post === undefined ? undefined : bodyField(post, "code")).toBe("ABCD-EFGH-JKMN-PQRS");
    expect(shown.container.textContent).toContain("Paired with the relay at 203.0.113.9:443 since");
    expect(shown.container.textContent).toContain("Its key's fingerprint is abcd-efgh");
    // In monospace, as every key's fingerprint is shown (the owner, 2026-12-07).
    expect(shown.container.querySelector("code")?.textContent).toBe("abcd-efgh");
    expect(shown.container.textContent).toContain(
      "Not tested yet. Devices are given it once a test passes, within a minute.",
    );
    // D538 rule 14: the outcome said, and the code, used once, emptied.
    expect(shown.container.querySelector("output.status-line--success")?.textContent).toBe(
      "Paired. It's tested now, and given to devices once the test passes.",
    );
    expect(inputLabelled(shown, "Pairing code")?.value).toBe("");
    expect(buttonWithText(shown.container, "Pair again")).toBeDefined();
  });

  it("says a failing relay in words, as needing fixing", async () => {
    const shown = await mountRelay({
      "GET /system/own-relay": [
        200,
        { ...paired, test: "failed", testedAtMs: Date.UTC(2026, 11, 1, 20, 5) },
      ],
    });
    await settleUntil(() => shown.container.querySelector(".needs-fixing output") !== null);
    expect(shown.container.querySelector(".needs-fixing output")?.textContent).toMatch(
      /^Its last test failed at .+: devices are not given it until a test passes\. Check that orpheum relay is running there and that its port 3478 is open to the internet\./u,
    );
  });

  it("says a passing relay is given to devices", async () => {
    const shown = await mountRelay({
      "GET /system/own-relay": [
        200,
        {
          ...paired,
          test: "passed",
          testedAtMs: Date.UTC(2026, 11, 1, 20, 5),
          isHandedOut: true,
        },
      ],
    });
    await settleUntil(() => shown.container.textContent.includes("Its last test passed at"));
    expect(shown.container.querySelector(".needs-fixing")).toBeNull();
    expect(shown.container.textContent).toContain(": devices away from home are given it.");
  });

  it("says a refused code at the code's field, in plain words", async () => {
    const shown = await mountRelay({
      "GET /system/own-relay": [200, none],
      "POST /system/own-relay": [
        422,
        {
          error: {
            code: "invalidRequest",
            message: "the relay refused the code",
            detail: {
              problems: [{ location: "body.code", message: "the relay refused the code" }],
            },
          },
        },
      ],
    });
    await settleUntil(() => pairButton(shown) !== undefined);
    await enter(inputLabelled(shown, "Relay's address"), "203.0.113.9");
    await enter(inputLabelled(shown, "Pairing code"), "ABCD-EFGH-JKMN-PQRS");
    await click(pairButton(shown));
    await settleUntil(() => shown.container.querySelector('[role="alert"]') !== null);
    expect(shown.container.querySelector('[role="alert"]')?.textContent).toBe(
      "The relay refused that code: it's mistyped, used already, or more than an hour old. Run orpheum relay code on the relay again for a new one.",
    );
    expect(inputLabelled(shown, "Pairing code")?.getAttribute("aria-invalid")).toBe("true");
    expect(inputLabelled(shown, "Relay's address")?.getAttribute("aria-invalid")).toBeNull();
  });

  it("says a relay not reached about its address", async () => {
    const shown = await mountRelay({
      "GET /system/own-relay": [200, none],
      "POST /system/own-relay": [
        502,
        {
          error: {
            code: "providerError",
            message: "the relay did not pair",
            detail: { reason: "unavailable" },
          },
        },
      ],
    });
    await settleUntil(() => pairButton(shown) !== undefined);
    await enter(inputLabelled(shown, "Relay's address"), "203.0.113.10");
    await enter(inputLabelled(shown, "Pairing code"), "ABCD-EFGH-JKMN-PQRS");
    await click(pairButton(shown));
    await settleUntil(() => shown.container.querySelector('[role="alert"]') !== null);
    expect(shown.container.querySelector('[role="alert"]')?.textContent).toBe(
      "Nothing answered at that address. Check that orpheum relay is running there and that its pairing port is open.",
    );
    expect(inputLabelled(shown, "Relay's address")?.getAttribute("aria-invalid")).toBe("true");
  });

  it("asks before unpairing, then forgets the relay", async () => {
    const heard: Heard[] = [];
    const shown = await mountRelay(
      {
        "GET /system/own-relay": [
          [200, paired],
          [200, none],
        ],
        "DELETE /system/own-relay": [204, null],
      },
      heard,
    );
    await settleUntil(() => buttonWithText(shown.container, "Unpair") !== undefined);
    await click(buttonWithText(shown.container, "Unpair"));
    expect(heard.map((each) => each.methodAndPath)).not.toContain("DELETE /system/own-relay");
    const question = shown.container.querySelector<HTMLElement>(
      'dialog[aria-label="Unpair your own relay?"]',
    );
    expect(question?.textContent).toContain("Devices away from home are no longer given it.");
    await click(buttonWithText(question ?? shown.container, "Unpair"));
    await settleUntil(() => shown.container.textContent.includes("No relay is paired."));
    expect(heard.map((each) => each.methodAndPath)).toContain("DELETE /system/own-relay");
  });

  it("is on the Network page, below the discovery", async () => {
    const heard: Heard[] = [];
    mounted = await mount(
      withServices(
        <Network />,
        servedBy(
          {
            "GET /system/own-relay": [200, none],
            "GET /system/discovery": [200, noDiscovery],
            ...networkPageReads,
          },
          heard,
        ),
      ),
    );
    const shown = mounted;
    await settleUntil(() => shown.container.querySelector("h2#own-relay") !== null);
    expect(heard.map((each) => each.methodAndPath)).toContain("GET /system/own-relay");
  });

  it("is no section on a server that keeps no own relay", async () => {
    const heard: Heard[] = [];
    const shown = await mountRelay(
      {
        "GET /system/own-relay": [
          404,
          { error: { code: "notFound", message: "this server keeps no own relay" } },
        ],
      },
      heard,
    );
    await settleUntil(() => heard.length === 1);
    await settleUntil(() => true);
    expect(shown.container.textContent).toBe("");
  });
});
