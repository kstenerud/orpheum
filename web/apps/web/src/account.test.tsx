// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { Account } from "./account.tsx";
import { MeContext } from "./signed-in-me.ts";
import {
  buttonNamed,
  click,
  enter,
  mount,
  refusal,
  servedBy,
  settleUntil,
  submit,
  type Answer,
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

/** The person's own choices, as GET /me carries them (D480 §2). */
const preferences = {
  isDialogueBoostOn: false,
  limitedNetworkCapKbps: 1296,
  isAutoplayOn: true,
  soundRangeMode: "full" as const,
  leftOutOfHomeLibraryIds: [],
  libraryOrder: { libraryIds: [], favoriteCount: 0 },
};

/** The account page for a session that may, or may not, change the account's security. */
async function accountOf(
  canManageAccount: boolean,
  ownLink: Answer = refusal(404, "notFound"),
  more: Answers = {},
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(
      <Account />,
      servedBy({
        "GET /me": [
          200,
          {
            id: 1,
            name: "owner",
            role: "user",
            isAdmin: false,
            rights: ["browse", "signOut"],
            canManageAccount,
            preferences,
          },
        ],
        "GET /me/own-link": ownLink,
        "GET /libraries": [200, { libraries: [] }],
        ...more,
      }),
    ),
  );
  return mounted.container;
}

describe("your account", () => {
  it("knows what the session may do from the shell's reading of who is signed in, asking no more (D478)", async () => {
    const heard: Heard[] = [];
    const me = {
      state: "loaded",
      value: {
        id: 1,
        name: "owner",
        role: "user",
        isAdmin: false,
        rights: Array.of<"browse" | "signOut">("browse", "signOut"),
        canManageAccount: true,
        canHostWatchTogether: false,
        canLinkTrakt: false,
        hasNoLibrary: false,
        preferences,
      },
    } as const;
    mounted = await mount(
      withServices(
        <MeContext value={{ me, readMeAgain: () => undefined, keepMe: () => undefined }}>
          <Account />
        </MeContext>,
        servedBy(
          {
            "GET /me/own-link": refusal(404, "notFound"),
            "GET /libraries": [200, { libraries: [] }],
          },

          heard,
        ),
      ),
    );
    await settleUntil(() => mounted?.container.querySelector("#playing-heading") !== null);
    expect(mounted.container.textContent).toContain("Change your password");
    expect(heard.map((each) => each.methodAndPath)).not.toContain("GET /me");
  });

  it("is ordered by how often each part is used: who is signed in, Playing, then the password behind a row, its devices on Devices (D838 K71, K72)", async () => {
    const page = await accountOf(true);
    await settleUntil(() => page.querySelector("#playing-heading") !== null);
    const headings = [...page.querySelectorAll("h2")].map((heading) => heading.textContent);
    expect(headings).toEqual(["Playing"]);
    const opener = buttonNamed(page, "Change your password");
    expect(opener?.getAttribute("aria-expanded")).toBe("false");
    expect(page.querySelector('input[autocomplete="current-password"]')).toBeNull();
    expect(page.textContent).not.toContain("Living room TV");
    await click(opener);
    expect(opener?.getAttribute("aria-expanded")).toBe("true");
    expect([...page.querySelectorAll("h2")].map((heading) => heading.textContent)).toEqual([
      "Playing",
      "Change password",
    ]);
  });

  it("puts a limited session's note at the top, under who is signed in (D419 §2)", async () => {
    const page = await accountOf(false);
    await settleUntil(() => page.querySelector("#playing-heading") !== null);
    const who = page.querySelector(".account__who");
    expect(who?.nextElementSibling?.tagName).toBe("P");
    expect(who?.nextElementSibling?.nextElementSibling?.querySelector("h2")?.textContent).toBe(
      "Playing",
    );
  });

  it("says who is signed in, as the rail's foot draws them (the owner, 2026-10-30)", async () => {
    const page = await accountOf(true);
    await settleUntil(() => page.querySelector(".account__who") !== null);
    expect(page.querySelector(".account__who .account-menu__who")?.textContent).toBe("Oowner");
    expect(buttonNamed(page, "Switch household")).toBeUndefined();
  });

  // D308 §8, D838 K71: Switch household left Switch user or sign out for Account, beside who is
  // signed in and at which household, where a discovery's loader runs the page.
  it("names the household signed in at, and offers to switch it only while a discovery's loader runs the page", async () => {
    let switched = 0;
    const services = {
      ...servedBy({
        "GET /me": [
          200,
          {
            id: 2,
            name: "partner",
            role: "user",
            isAdmin: false,
            rights: ["browse", "signOut"],
            preferences,
          },
        ],
        "GET /libraries": [200, { libraries: [] }],
      }),
      realm: "lakehouse",
      switchHousehold: () => {
        switched += 1;
      },
    };
    mounted = await mount(withServices(<Account />, services));
    const page = mounted.container;
    await settleUntil(() => page.querySelector(".account__who") !== null);
    expect(page.querySelector(".account-menu__who")?.textContent).toBe("Ppartnerat lakehouse");
    await click(buttonNamed(page, "Switch household"));
    expect(switched).toBe(1);
  });

  it("offers a session that may not change the account's security only what it may do, and says where to do the rest (D292 §4)", async () => {
    const limited = await accountOf(false);
    await settleUntil(() => limited.querySelector(".account__who") !== null);
    expect(limited.textContent).not.toContain("Change your password");
    expect(limited.textContent).toContain("not change your password");
    mounted?.unmount();
    const full = await accountOf(true);
    await settleUntil(() => full.querySelector(".account__who") !== null);
    expect(full.textContent).toContain("Change your password");
    expect(full.textContent).not.toContain("not change your password");
  });

  it("marks the current password invalid while a wrong one shows, described by what it says, until it is typed again", async () => {
    const page = await accountOf(true, refusal(404, "notFound"), {
      "PUT /me/password": refusal(403, "forbidden"),
    });
    await settleUntil(() => buttonNamed(page, "Change your password") !== undefined);
    await click(buttonNamed(page, "Change your password"));
    const current = page.querySelector('input[autocomplete="current-password"]');
    const form = current?.closest("form");
    const fresh = form?.querySelector('input[autocomplete="new-password"]');
    await enter(current, "old");
    await enter(fresh, "new-secret");
    await submit(form);
    await settleUntil(() => form?.querySelector("output") !== null);
    const said = form?.querySelector("output");
    expect(current?.getAttribute("aria-invalid")).toBe("true");
    expect(current?.getAttribute("aria-describedby")).toBe(said?.id);
    expect(fresh?.hasAttribute("aria-invalid")).toBe(false);
    await enter(current, "older");
    expect(current?.hasAttribute("aria-invalid")).toBe(false);
  });

  it("offers the person's own autoplay to any session of theirs (plans/up-next.md)", async () => {
    for (const canManage of [false, true]) {
      const page = await accountOf(canManage);
      expect(page.textContent).toContain("Play the next episode automatically");
      mounted?.unmount();
    }
    mounted = undefined;
  });
});

describe("an admin's administering from away (D302)", () => {
  it("is not offered to a person who is no admin", async () => {
    const person = await accountOf(true);
    expect(person.textContent).not.toContain("Administering from away from home");
  });
});
