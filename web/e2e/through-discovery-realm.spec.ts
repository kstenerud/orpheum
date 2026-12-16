// SPDX-License-Identifier: MPL-2.0

/**
 * The paid discovery's realm sign-in (D297, D298), in a spec of its own: its discovery has a realm,
 * and the core holds one discovery, so it cannot share through-discovery.spec.ts's.
 */

import { expect, request } from "@playwright/test";

import { test } from "./browser-map.ts";
import {
  connectAndClaim,
  fieldOf,
  ownersToken,
  signedIn,
  startDiscovery,
} from "./discovery-pages.ts";
import { serverUrl } from "./pages.ts";
import { owner } from "./server.ts";

/**
 * A person with no link at a paid discovery's page (D297, D298): the discovery has the realm
 * karlnas, and the owner, having signed in once with their password since the core was given it, has
 * a realm key. On the page they type the realm, their name and their password, the discovery passes
 * the sign-in to the core, the core's tag proves the answer its own, and the app opens signed in, the
 * realm in its navigation.
 */
test("a person with no link signs in at a paid discovery's page by realm, name and password", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const discovery = await startDiscovery({ realm: "karlnas" });
  const api = await request.newContext();
  const token = await ownersToken(api);
  try {
    await connectAndClaim(api, token, discovery.address);
    // A sign-in with the password since the core has its realm makes the owner's realm key, and the
    // sign-in waits for the core's signalling connection, as one long after its claim finds it.
    await ownersToken(api);
    await expect
      .poll(
        async () =>
          fieldOf(await (await api.get(`${discovery.address}/dev/core`)).json(), "isOnline"),
        {
          timeout: 60_000,
        },
      )
      .toBe(true);
    // The realm sign-in is at the loader's own origin, which hands the browser on to the core's.
    await page.goto(discovery.loaderOrigin);
    // The loader's page says which device it is on its root, as the client's does (D734).
    await expect(page.locator("html")).toHaveAttribute("data-form", "desk");
    await page.getByLabel("Household", { exact: true }).fill("KarlNAS");
    await page.getByLabel("Username", { exact: true }).fill(owner.name);
    await page.getByLabel("Password", { exact: true }).fill(owner.password);
    await page.getByLabel("Remember my household").check();
    await page.getByRole("button", { name: "Sign in" }).click();
    // The household is said with the person's name at the foot of the rail's open panel (D724 §5).
    await page.getByRole("button", { name: "Open menu" }).click({ timeout: 60_000 });
    await expect(page.locator(".navigation__who")).toContainText("karlnas");
    expect(new URL(page.url()).hostname.endsWith(".localhost")).toBe(true);
    await expect(page.locator(".navigation__area .navigation__icon").first()).toBeVisible();
    // The menu is left open: closing it steps back off the entry it holds in the history
    // (modal-layer.ts), a step the browser takes a moment later, and one still on its way when the
    // page is sent to the loader lands after it and takes the browser back to the app.
    // Back at the loader, the household is listed, and Forget forgets it; how the list is laid out
    // is realm-sign-in.browser.test.tsx's.
    await page.goto(`${discovery.loaderOrigin}/?households=`);
    await page.getByRole("button", { name: "Forget karlnas" }).click();
    await page.getByRole("button", { name: "Forget it" }).click();
    await expect(page.locator(".loader-households li")).toHaveCount(0);
  } finally {
    await api.delete(`${serverUrl()}/api/v1/system/discovery`, { headers: signedIn(token) });
    await api.dispose();
    discovery.process.kill();
  }
});
