// SPDX-License-Identifier: MPL-2.0

/**
 * The realm sign-in, the household at the head of the navigation and the loader's household list as a real browser lays them out
 * (vitest's browser mode): the browser tier's realm test checked these after a whole sign-in
 * through a discovery, where a stylesheet alone decides them (the owner, 2026-10-18).
 */

// Every page's ground, as the client's entry lays it (client-main.tsx): its tokens and base rules.
import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import { guardFormsOk } from "./form-ok.ts";
import { HouseholdList } from "./loader-at-loader-origin.tsx";
import { RealmSignIn } from "./realm-sign-in.tsx";
import { mount } from "./test-dom.tsx";
import { withInputLayer } from "./test-input-layer.tsx";

/** The window a browser test opens with, a phone's, and a desktop's, whose rail has a panel. */
const phone = { width: 414, height: 896 };
const desktop = { width: 1280, height: 800 };

const ignore = (): void => undefined;

describe("the realm's pages, laid out by a real browser", () => {
  it("sets the remember box in one row beside its words", async () => {
    const mounted = await mount(
      <RealmSignIn
        rememberedRealm={undefined}
        isSending={false}
        problem={undefined}
        onSubmit={ignore}
      />,
    );
    const check = mounted.container.querySelector(".checkbox__row");
    expect(check === null ? "" : getComputedStyle(check).display).toBe("flex");
    mounted.unmount();
  });

  // The owner's Fire TV, 2026-10-30: OK on "remember my realm" signed in at once. A real Enter on a
  // checkbox in a form is the browser's implicit submission; the loader's guard (form-ok.ts) ticks the
  // box and submits nothing.
  it("ticks the remember box on OK, as the loader's page guards it, and submits nothing", async () => {
    const submitted: boolean[] = [];
    const stopGuard = guardFormsOk(
      { target: window, focused: () => document.activeElement },
      () => undefined,
    );
    const mounted = await mount(
      <RealmSignIn
        rememberedRealm={undefined}
        isSending={false}
        problem={undefined}
        onSubmit={(typed) => submitted.push(typed.isRemembered)}
      />,
    );
    try {
      // Filled in, as a person does before the box: an empty required field holds the submit back.
      for (const field of mounted.container.querySelectorAll<HTMLInputElement>(
        'input:not([type="checkbox"])',
      )) {
        await userEvent.type(field, "karlnas1");
      }
      const box = mounted.container.querySelector<HTMLInputElement>('input[type="checkbox"]');
      box?.focus();
      await userEvent.keyboard("{Enter}");
      // eslint-disable-next-line no-restricted-syntax -- proves nothing is submitted
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(box?.checked).toBe(true);
      expect(submitted).toEqual([]);
    } finally {
      mounted.unmount();
      stopGuard();
    }
  });

  it("keeps the realm at the foot of the navigation's panel on one line, cut short where it is too long (D297 §5)", async () => {
    // A panel is a rail's, opened by its chevron: a phone's three tabs have none, and say the
    // household on You's page (slice 7 of the interface's revamp).
    await page.viewport(desktop.width, desktop.height);
    const mounted = await mount(
      withInputLayer(
        <AppShell
          isAdmin={false}
          canHostWatchTogether={false}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={{ name: "owner", deviceName: undefined }}
          realm="karlnas"
        >
          <p>screen</p>
        </AppShell>,
      ),
    );
    try {
      const realm = mounted.container.querySelector(".navigation__panel .account-menu__realm");
      expect(realm?.textContent).toBe("at karlnas");
      expect(realm === null ? "" : getComputedStyle(realm).whiteSpace).toBe("nowrap");
    } finally {
      mounted.unmount();
      await page.viewport(phone.width, phone.height);
    }
  });

  it("lists each household with a small Forget at its row's end, level with its name (the owner, 2026-10-17)", async () => {
    const mounted = await mount(
      <HouseholdList
        listed={[{ coreId: "core1", fingerprint: "f", realm: "karlnas", name: "", lastUsedAt: 0 }]}
        originOf={() => "https://core1.example"}
        onForget={ignore}
        onJoin={ignore}
      />,
    );
    const { container } = mounted;
    const list = container.querySelector(".loader-households")?.getBoundingClientRect();
    const name = container.querySelector(".loader-households a")?.getBoundingClientRect();
    const forget = container.querySelector(".loader-households button")?.getBoundingClientRect();
    if (list === undefined || name === undefined || forget === undefined) {
      throw new Error("the household list is drawn nowhere");
    }
    expect(forget.width).toBeLessThan(list.width / 2);
    expect(Math.abs(forget.top + forget.height / 2 - (name.top + name.height / 2))).toBeLessThan(3);
    mounted.unmount();
  });
});
