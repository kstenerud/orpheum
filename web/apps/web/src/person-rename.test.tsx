// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { UserPage } from "./user.tsx";
import {
  enter,
  fire,
  mount,
  servedBy,
  submit,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/*
 * A person's name on their page (D738): what it may hold, said at the field (§4); the admin renaming
 * themselves beyond a change of case gives their password, which keeps their sign-in from away
 * working, and renaming someone else so says that theirs was dropped, and how they make it again (§2).
 */

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The page of person 5, Dan, read by the admin whose id is meId, the server answering a rename so. */
async function dansPage(meId: number, renamed: Answers[string], heard: Heard[]): Promise<Mounted> {
  return await mount(
    withServices(
      <UserPage userId={5} />,
      servedBy(
        {
          "GET /me": [
            200,
            {
              id: meId,
              name: "owner",
              role: "admin",
              isAdmin: true,
              rights: ["browse", "signOut", "administer"],
            },
          ],
          "GET /users/5": [200, { user: { id: 5, name: "Dan", role: "admin", hasPassword: true } }],
          "GET /users/5/devices": [200, { devices: [] }],
          "GET /roles": [200, { capabilities: [], roles: [] }],
          "PUT /users/5": renamed,
        },
        heard,
      ),
    ),
  );
}

/** The name's field, by its label. */
function nameInput(container: HTMLElement): HTMLInputElement | null {
  const label = [...container.querySelectorAll("label")].find(
    (each) => each.textContent.trim() === "Name",
  );
  return container.querySelector<HTMLInputElement>(`#${label?.htmlFor ?? "none"}`);
}

/** The bodies of the renames sent. */
function renames(heard: readonly Heard[]): unknown[] {
  return heard.filter((each) => each.methodAndPath === "PUT /users/5").map((each) => each.body);
}

it("says what a name may hold", async () => {
  mounted = await dansPage(1, [200, { isAwayKeyDropped: false }], []);
  expect(mounted.container.textContent).toContain("Letters, digits, - _ and . only");
});

it("renames someone else at once, and says their sign-in from away was dropped and how to make it again", async () => {
  const heard: Heard[] = [];
  mounted = await dansPage(1, [200, { isAwayKeyDropped: true }], heard);
  const name = nameInput(mounted.container);
  await enter(name, "dana");
  await fire(name, new FocusEvent("focusout", { bubbles: true }));
  expect(renames(heard)).toEqual([{ name: "dana" }]);
  expect(mounted.container.querySelector('input[type="password"]')).toBeNull();
  expect(mounted.container.textContent).toContain(
    "dana can't sign in from away until they sign in once at home, or set a new password from a reset password link.",
  );
});

it("says nothing of sign-in from away for someone else who had no key to drop", async () => {
  const heard: Heard[] = [];
  mounted = await dansPage(1, [200, { isAwayKeyDropped: false }], heard);
  const name = nameInput(mounted.container);
  await enter(name, "dana");
  await fire(name, new FocusEvent("focusout", { bubbles: true }));
  expect(renames(heard)).toEqual([{ name: "dana" }]);
  expect(mounted.container.textContent).not.toContain("can't sign in from away");
});

it("asks the admin renaming themselves for their password, and sends the name only with it", async () => {
  const heard: Heard[] = [];
  mounted = await dansPage(5, [200, { isAwayKeyDropped: false }], heard);
  const container = mounted.container;
  const name = nameInput(container);
  await enter(name, "dana");
  await fire(name, new FocusEvent("focusout", { bubbles: true }));
  expect(renames(heard)).toEqual([]);
  expect(container.textContent).toContain("a new username needs your password");
  await enter(container.querySelector('input[type="password"]'), "the admin's password");
  await submit(name?.closest("form"));
  expect(renames(heard)).toEqual([{ name: "dana", currentPassword: "the admin's password" }]);
  expect(container.querySelector('input[type="password"]')).toBeNull();
});

it("renames the admin's own name in another case alone at once, with no password", async () => {
  const heard: Heard[] = [];
  mounted = await dansPage(5, [200, { isAwayKeyDropped: false }], heard);
  const name = nameInput(mounted.container);
  await enter(name, "DAN");
  expect(mounted.container.querySelector('input[type="password"]')).toBeNull();
  await fire(name, new FocusEvent("focusout", { bubbles: true }));
  expect(renames(heard)).toEqual([{ name: "DAN" }]);
});
