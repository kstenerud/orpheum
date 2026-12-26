// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { Network } from "./network.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleAnswers,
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
  await settleUntil(() => shown.querySelector("details.system__fold") !== null);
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

it("offers an admin no choice of their own of administering from away: it is the server's setting (D856 §2, D860 §1)", async () => {
  // Even were /me to still say an admin's old choice, as it did before D856, the page draws none.
  const me = {
    id: 1,
    name: "admin",
    role: "admin",
    isAdmin: true,
    canManageAccount: true,
    adminAway: "always",
    isFromHome: true,
  };
  const page = await networkOf(none, { "GET /me": [200, me] });
  expect(page.querySelector("#admin-away-heading")).toBeNull();
  expect(page.textContent).not.toContain("Administering from away from home");
  expect(page.querySelector('[role="switch"]')).toBeNull();
});

/** The server's setting of administering from away, on as it starts (D860 §1). */
const fromAway = {
  key: "shouldAdministerFromAway",
  kind: "bool",
  description: "",
  value: true,
  startingValue: true,
  isModified: false,
  isImportant: false,
  section: "remoteAccess",
  setAtMs: 0,
};

/** An admin's /me, at home or away (D860 §4). */
function adminMe(isFromHome: boolean): object {
  return {
    id: 1,
    name: "admin",
    role: "admin",
    isAdmin: true,
    canManageAccount: true,
    ...(isFromHome ? { isFromHome } : {}),
  };
}

/** Network with the setting on, for an admin at home or away, the switch pressed off. */
async function administeringFromAwayTurnedOff(isFromHome: boolean, heard: Heard[]): Promise<void> {
  const page = await networkOf(
    none,
    {
      "GET /me": [200, adminMe(isFromHome)],
      "GET /config": [200, { settings: [fromAway] }],
      "PUT /config": [200, { settings: [{ ...fromAway, value: false, isModified: true }] }],
    },
    heard,
  );
  await settleUntil(
    () => page.querySelector('#setting-shouldAdministerFromAway [role="switch"]') !== null,
  );
  expect(page.querySelector("#setting-shouldAdministerFromAway")?.textContent).toContain(
    "Administer from outside the home",
  );
  await settleAnswers();
  await click(page.querySelector('#setting-shouldAdministerFromAway [role="switch"]'));
}

/** The requests that changed a setting. */
function configPuts(heard: readonly Heard[]): unknown[] {
  return heard.filter((each) => each.methodAndPath === "PUT /config").map((each) => each.body);
}

it("asks an admin away before administering from away is turned off, and sends it only once confirmed (D860 §4)", async () => {
  const heard: Heard[] = [];
  await administeringFromAwayTurnedOff(false, heard);
  const asked = document.querySelector<HTMLDialogElement>("dialog[open]");
  expect(asked?.textContent).toContain("Administer from home alone?");
  expect(asked?.textContent).toContain("You administer it again only from home");
  expect(configPuts(heard)).toEqual([]);
  await click(buttonWithText(document.body, "Keep administering from away"));
  expect(document.querySelector("dialog[open]")).toBeNull();
  expect(configPuts(heard)).toEqual([]);
  await click(
    mounted?.container.querySelector('#setting-shouldAdministerFromAway [role="switch"]'),
  );
  await click(buttonWithText(document.body, "Administer from home alone"));
  await settleUntil(() => configPuts(heard).length > 0);
  expect(configPuts(heard)).toEqual([{ valuesByKey: { shouldAdministerFromAway: false } }]);
});

it("turns administering from away off at once for an admin at home, who can turn it on again (D860 §4)", async () => {
  const heard: Heard[] = [];
  await administeringFromAwayTurnedOff(true, heard);
  await settleUntil(() => configPuts(heard).length > 0);
  expect(document.querySelector("dialog[open]")).toBeNull();
  expect(configPuts(heard)).toEqual([{ valuesByKey: { shouldAdministerFromAway: false } }]);
});
