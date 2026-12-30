// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { InDebugDrawer } from "./debug-tools.tsx";
import { isToolsShownKey, DebugToolsContext } from "./debug-tools-hooks.ts";
import { click, mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { createNavigation } from "./navigation.ts";
import { fakePlace, testServices, withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  localStorage.clear();
});

/** The debug switch's checkbox on the page, once drawn. */
function debugToolsBox(): HTMLInputElement | undefined {
  return (
    [...document.querySelectorAll("label")]
      .find((label) => label.textContent.includes("Show debug tools"))
      ?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? undefined
  );
}

/** The Debug drawer's opener, once drawn. */
function drawerOpener(): HTMLButtonElement | undefined {
  return [...document.querySelectorAll("button")].find((button) => button.textContent === "Debug");
}

/** The signed-in app at path, for a person who is an admin or not. */
async function appAt(path: string, isAdmin: boolean): Promise<Mounted> {
  return await mount(
    withServices(<App />, {
      ...servedBy(
        {
          "GET /client-settings": [200, {}],
          "GET /me/together": [200, { sessions: [] }],
          "GET /libraries": [200, { libraries: [] }],
          "GET /me": [
            200,
            {
              id: 1,
              name: "owner",
              role: isAdmin ? "admin" : "user",
              isAdmin,
              rights: isAdmin ? ["browse", "signOut", "administer"] : ["browse", "signOut"],
            },
          ],
          "GET /me/devices": [200, { devices: [] }],
          "GET /home": [200, { continueWatching: [] }],
          "GET /needs-attention": [200, { pages: {} }],
          "GET /system/update": [200, { version: "dev", checkedAtMs: 0 }],
          "GET /system/videos": [
            200,
            { nodeName: "nas", folder: "/var/orpheum/system-videos", videos: [] },
          ],
          "GET /me/own-link": [404, {}],
          "GET /me/preferences": [200, { isDialogueBoostOn: false, isAutoplayOn: true }],
        },
        [],
        "token",
      ),
      navigation: createNavigation(fakePlace(path)),
    }),
  );
}

describe("debug tools (R72: an admin's, per device, in one Debug drawer)", () => {
  it("are drawn into the drawer's panel, never in place, and nowhere without one", () => {
    const tool = (
      <p>
        before<InDebugDrawer>a debug readout</InDebugDrawer>after
      </p>
    );
    expect(renderToStaticMarkup(withServices(tool, testServices("token")))).toBe(
      "<p>beforeafter</p>",
    );
  });

  it("go into the panel the shell gives, not where the page draws them", async () => {
    const panel = document.createElement("div");
    mounted = await mount(
      <DebugToolsContext value={panel}>
        <p>
          before<InDebugDrawer>a debug readout</InDebugDrawer>after
        </p>
      </DebugToolsContext>,
    );
    expect(mounted.container.textContent).toBe("beforeafter");
    expect(panel.textContent).toBe("a debug readout");
  });

  it("are turned on by an admin on Server › Diagnostics › Debug tools, kept on this device alone", async () => {
    mounted = await appAt("/diagnostics/debug-tools", true);
    await settleUntil(() => debugToolsBox() !== undefined);
    expect(debugToolsBox()?.checked).toBe(false);
    expect(drawerOpener()).toBeUndefined();
    await click(debugToolsBox());
    await settleUntil(() => drawerOpener() !== undefined);
    expect(localStorage.getItem(isToolsShownKey)).toBe("1");
    await click(drawerOpener());
    await settleUntil(() => document.querySelector('dialog[aria-label="Debug"]') !== null);
    expect(document.body.textContent).toContain("Show cast log");
  });

  it("hold the keys the page heard and the controllers it sees, in the drawer", async () => {
    localStorage.setItem(isToolsShownKey, "1");
    mounted = await appAt("/diagnostics/debug-tools", true);
    await settleUntil(() => drawerOpener() !== undefined);
    await click(drawerOpener());
    await settleUntil(() => document.querySelector('dialog[aria-label="Debug"]') !== null);
    const headings = [...document.querySelectorAll('dialog[aria-label="Debug"] h3')].map(
      (heading) => heading.textContent,
    );
    expect(headings).toEqual(expect.arrayContaining(["Keys heard", "Controllers seen"]));
  });

  it("are not offered to a viewer, nor shown to one on a device whose switch is on", async () => {
    localStorage.setItem(isToolsShownKey, "1");
    for (const path of ["/diagnostics/debug-tools", "/account"]) {
      mounted = await appAt(path, false);
      await settleUntil(() => mounted?.container.textContent !== "");
      expect(debugToolsBox()).toBeUndefined();
      expect(drawerOpener()).toBeUndefined();
      mounted.unmount();
      mounted = undefined;
    }
  });

  it("are shown to an admin on a device whose switch was left on", async () => {
    localStorage.setItem(isToolsShownKey, "1");
    mounted = await appAt("/", true);
    await settleUntil(() => drawerOpener() !== undefined);
  });
});
