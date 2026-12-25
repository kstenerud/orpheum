// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { Network } from "./network.tsx";
import { click, mount, servedBy, settleUntil, type Heard, type Mounted } from "./test-dom.tsx";
import { networkPageReads } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** GET /system/discovery on a server linked to no discovery. */
const none = {
  issuer: "",
  rootKeys: [],
  rootVersion: 0,
  isSuggested: false,
  documentAtMs: 0,
  fingerprint: "",
  published: [],
  probe: [],
  claimExpiresAtMs: 0,
  removedAtMs: 0,
  lastHeartbeatAtMs: 0,
  deadEndsLastWeek: 0,
  copyRefusedAtMs: 0,
  stoodAsideAtMs: 0,
  rekeyEquivocatedAtMs: 0,
  portMapping: { isWanted: false, checkedAtMs: 0, mappings: [], problems: [] },
};

/** GET /system/own-relay where none is paired. */
const noRelay = {
  isPaired: false,
  pairedAtMs: 0,
  test: "untested",
  testedAtMs: 0,
  isHandedOut: false,
};

/** GET /me for an admin, at home or away, who administers from away or not. */
function admin(adminAway: "never" | "always", isFromHome: boolean, homeAddresses?: string[]) {
  return {
    id: 1,
    name: "admin",
    role: "admin",
    isAdmin: true,
    canManageAccount: true,
    adminAway,
    isFromHome,
    ...(homeAddresses === undefined ? {} : { homeAddresses }),
  };
}

/** The Network page, its discovery's standing standing and whatever else answers says. */
async function networkOf(
  standing: object,
  answers: Parameters<typeof servedBy>[0] = {},
  heard: Heard[] = [],
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <Network />,
      servedBy(
        {
          ...networkPageReads,
          "GET /system/discovery": [200, standing],
          "GET /system/own-relay": [200, noRelay],
          ...answers,
        },
        heard,
      ),
    ),
  );
  const shown = mounted.container;
  await settleUntil(() => shown.querySelector("#admin-away-heading") !== null);
  return shown;
}

it("Network says when the public name's certificate expires, or that there is none yet (D243 §6)", async () => {
  const name = "media.orpheum-app.com";
  const obtained = await networkOf({
    ...none,
    certificate: { name, expiresAtMs: 1_797_000_000_000 },
  });
  expect(obtained.textContent).toContain(`The certificate for ${name}`);
  expect(obtained.textContent).toContain("it is renewed a month before.");
  mounted?.unmount();
  const notYet = await networkOf({ ...none, certificate: { name } });
  expect(notYet.textContent).toContain(`The certificate for ${name} is not obtained yet`);
  expect(notYet.textContent).toContain("See its renewal, and why it failed if it did, in Activity");
});

it("draws every warning on Network itself, none inside a closed fold (K42, plan answer 3.2)", async () => {
  const home = { httpsPort: 8443, webrtcPort: 8443, router: "" };
  const everything = {
    ...none,
    issuer: "https://discovery.example",
    state: "claimed",
    copyRefusedAtMs: 1_790_000_000_000,
    copyRefusedFrom: "192.0.2.7",
    stoodAsideAtMs: 1_790_000_000_000,
    removedAtMs: 1_790_000_000_000,
    rekeyEquivocatedAtMs: 1_790_000_000_000,
    documentStaleAtMs: 1_790_000_000_000,
    documentProblem: "signature does not verify",
    deprecatedUntil: "2027-06-01",
    isHomePortExposed: true,
    awayPort: 443,
    deadEndsLastWeek: 3,
    problem: "connection refused",
    portMapping: { isWanted: true, checkedAtMs: 0, mappings: [], problems: ["UPnP: refused"] },
    certificate: { name: "media.orpheum-app.com" },
  };
  const page = await networkOf(everything, {
    "GET /system/network": [
      200,
      {
        kept: { ...home, httpsPort: 8444 },
        running: home,
        fellBack: ["httpsPort"],
        pending: true,
        appliedBy: "restart",
      },
    ],
  });
  await settleUntil(() => page.querySelectorAll(".needs-fixing").length >= 13);
  const warnings = [...page.querySelectorAll(".needs-fixing")];
  // Each state above, and the setting that fell back and the restart it waits on.
  expect(warnings.length).toBeGreaterThanOrEqual(13);
  for (const warning of warnings) {
    expect(warning.closest("details:not([open])"), warning.textContent).toBeNull();
  }
});

describe("an admin's administering from away (D302)", () => {
  it("is on unless turned off, and turned on again from home (D606)", async () => {
    const heard: Heard[] = [];
    const page = await networkOf(
      none,
      {
        "GET /me": [
          [200, admin("never", true)],
          [200, admin("always", true)],
        ],
        "PUT /me/admin-away": [204, {}],
      },
      heard,
    );
    const box = page.querySelector<HTMLButtonElement>(
      'section[aria-labelledby="admin-away-heading"] [role="switch"]',
    );
    expect(box?.getAttribute("aria-checked")).toBe("false");
    await click(box);
    // The page reads /me again once the server kept it, and draws the setting anew from its answer.
    const checkedNow = (): string | null | undefined =>
      page
        .querySelector('section[aria-labelledby="admin-away-heading"] [role="switch"]')
        ?.getAttribute("aria-checked");
    await settleUntil(() => checkedNow() === "true");
    expect(checkedNow()).toBe("true");
    expect(heard.find((request) => request.methodAndPath === "PUT /me/admin-away")?.body).toEqual({
      adminAway: "always",
    });
  });

  it("is changed from home alone: away it is disabled and says where home is, once it is ready (plan answer 3.3)", async () => {
    const atHome = await networkOf(none, { "GET /me": [200, admin("always", true)] });
    const boxAtHome = atHome.querySelector<HTMLButtonElement>(
      'section[aria-labelledby="admin-away-heading"] [role="switch"]',
    );
    expect(boxAtHome?.disabled).toBe(false);
    expect(atHome.textContent).not.toContain("Change this at home");
    mounted?.unmount();
    const away = await networkOf(none, { "GET /me": [200, admin("always", false)] });
    expect(
      away.querySelector<HTMLButtonElement>(
        'section[aria-labelledby="admin-away-heading"] [role="switch"]',
      )?.disabled,
    ).toBe(true);
    expect(away.textContent).toContain("Change this at home, on the server's own network.");
    mounted?.unmount();
    const homeAddress = "https://192-168-1-250.k7xq2.orpheum-core.com:8443";
    const awayKnowingHome = await networkOf(none, {
      "GET /me": [200, admin("always", false, [homeAddress])],
    });
    const section = awayKnowingHome.querySelector('section[aria-labelledby="admin-away-heading"]');
    expect(section?.querySelector("a")?.getAttribute("href")).toBe(homeAddress);
  });
});
