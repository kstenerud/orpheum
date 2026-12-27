// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { Devices } from "./devices.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  refusal,
  servedBy,
  settleUntil,
  type Answer,
  type Mounted,
} from "./test-dom.tsx";
import { television } from "./test-fixtures.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const home = "https://192-168-1-250.k7xq2.orpheum-core.com:8443";
const secret = "123456789abcdefghjkmnpqrstvwx";

/** Devices for a session that may, or may not, change the account's security. */
async function devicesOf(
  canManageAccount: boolean,
  ownLink: Answer = refusal(404, "notFound"),
  homeAddresses: readonly string[] = [],
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <Devices />,
      servedBy({
        "GET /me/devices": [200, { devices: [television()] }],
        "GET /me": [
          200,
          {
            id: 1,
            name: "owner",
            role: "user",
            isAdmin: false,
            rights: ["browse", "signOut"],
            canManageAccount,
            homeAddresses,
          },
        ],
        "GET /me/own-link": ownLink,
      }),
    ),
  );
  const page = mounted.container;
  await settleUntil(() => page.textContent.includes("Living room TV"));
  return page;
}

describe("Devices (D838 K72)", () => {
  // Plan 8.2: a session a code signed in sees why, the home address and its devices, and no more.
  it("offers a session a code signed in only the home address and its devices, and says where to do the rest (D292 §4)", async () => {
    const limited = await devicesOf(false, [200, { secret, expiresAtMs: 2 }], [home]);
    expect(limited.textContent).toContain("not change your password");
    expect(limited.querySelector(".devices__home-address a")?.getAttribute("href")).toBe(home);
    expect(limited.querySelector(".devices__own-link")).toBeNull();
    for (const withheld of ["Activate a device", "Sign out everywhere"]) {
      expect(limited.innerHTML).not.toContain(withheld);
    }
    await click(buttonNamed(limited, "More for Living room TV"));
    expect(buttonWithText(limited, "When")).toBeDefined();
    expect(buttonWithText(limited, "Remove")).toBeUndefined();
    mounted?.unmount();
    const full = await devicesOf(true);
    expect(full.textContent).toContain("Activate a device");
    expect(full.innerHTML).toContain("More for Living room TV");
    expect(full.textContent).not.toContain("not change your password");
  });

  it("shows the link the person registered by, to open or scan on another device, saying what it is for (D292 §4)", async () => {
    const link = "https://app.example/r#123456789abcdefghjkmnpqrstvwx";
    const page = await devicesOf(true, [200, { secret, link, expiresAtMs: 2 }]);
    const own = page.querySelector(".devices__own-link");
    expect(own?.querySelector("output")?.textContent).toBe(link);
    expect(own?.querySelector('img[alt="Your link, as a QR code"]')).not.toBeNull();
    expect(own?.textContent).toContain("wherever it is");
    mounted?.unmount();
    // On the server's own origin, before a discovery claims it, the link is the origin's.
    const origin = await devicesOf(true, [200, { secret, expiresAtMs: 2 }]);
    await settleUntil(() => origin.querySelector(".devices__own-link output") !== null);
    expect(origin.querySelector(".devices__own-link output")?.textContent).toBe(
      `http://orpheum.test/r#${secret}`,
    );
  });

  it("adds a phone or computer by the link, the home address, both or neither, the section gone with neither", async () => {
    const parts = async (ownLink: Answer, addresses: readonly string[]): Promise<string[]> => {
      const page = await devicesOf(true, ownLink, addresses);
      await settleUntil(
        () => page.querySelector(".devices__own-link") !== null || ownLink[0] !== 200,
      );
      const section = page.querySelector('section[aria-labelledby="devices-add-heading"]');
      const found = [".devices__own-link", ".devices__home-address"].filter(
        (part) => (section?.querySelector(part) ?? null) !== null,
      );
      mounted?.unmount();
      mounted = undefined;
      return section === null ? ["no section"] : found;
    };
    const link: Answer = [200, { secret, expiresAtMs: 2 }];
    const none = refusal(404, "notFound");
    expect(await parts(link, [home])).toEqual([".devices__own-link", ".devices__home-address"]);
    expect(await parts(link, [])).toEqual([".devices__own-link"]);
    expect(await parts(none, [home])).toEqual([".devices__home-address"]);
    expect(await parts(none, [])).toEqual(["no section"]);
  });
});
