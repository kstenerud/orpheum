// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { IsAdminContext } from "./is-admin.ts";
import { LibraryBrowse } from "./library-browse.tsx";
import { Users } from "./users.tsx";
import { UserPage } from "./user.tsx";
import {
  anyButton,
  buttonWithText,
  chooseIn,
  click,
  enter,
  fire,
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  submit,
  type Answer,
  type Answers,
  type Heard,
  type Mounted,
  unanswered,
} from "./test-dom.tsx";
import type { Services } from "./services.ts";
import { MeContext, type SignedInMe } from "./signed-in-me.ts";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const ignore = (): void => undefined;

const roles = {
  capabilities: ["administer"],
  roles: [
    {
      id: 1,
      name: "admin",
      isBuiltin: true,
      capabilities: ["administer"],
      isEveryLibrary: true,
      libraries: [],
      holderCount: 1,
    },
    {
      id: 2,
      name: "user",
      isBuiltin: true,
      capabilities: [],
      isEveryLibrary: false,
      libraries: [],
      holderCount: 1,
    },
    {
      id: 3,
      name: "family",
      isBuiltin: false,
      capabilities: [],
      isEveryLibrary: false,
      libraries: [{ libraryId: 1 }],
      holderCount: 0,
    },
  ],
};

const noLibraryChosen = "This role has no library yet";
const noLibraryTicked = "No library is ticked for this role";

function me(id: number, hasNoLibrary = false): Answers[string] {
  return [
    200,
    {
      id,
      name: "someone",
      role: "admin",
      isAdmin: true,
      canHostWatchTogether: true,
      canLinkTrakt: false,
      hasNoLibrary,
    },
  ];
}

/** A person's page, as the admin with id adminId sees it, and the services it reaches. */
async function mountPerson(
  adminId: number,
  heard: Heard[] = [],
): Promise<{ readonly page: Mounted; readonly services: Services }> {
  const services = servedBy(
    {
      "GET /me": me(adminId),
      "GET /users/5": [
        200,
        {
          user: { id: 5, name: "Dan", role: "user", hasPassword: true },
        },
      ],
      "GET /users/5/devices": [200, { devices: [] }],
      "GET /roles": [200, roles],
      "DELETE /users/5": [204, null],
    },
    heard,
  );
  return { page: await mount(withServices(<UserPage userId={5} />, services)), services };
}

it("warns when the role chosen for someone new, or ticked for nobody, reaches no library", async () => {
  const answers = {
    "GET /users": [200, { users: [] }],
    "GET /roles": [200, roles],
    "GET /libraries": [200, { libraries: [] }],
    "GET /invitations": [200, { invitations: [] }],
  } as const;
  mounted = await mount(withServices(<Users />, servedBy(answers)));
  await click(buttonWithText(mounted.container, "Invite someone"));
  const invitation = buttonWithText(mounted.container, "Make their link")?.closest("form");
  expect(invitation?.textContent).toContain(noLibraryChosen);
  await chooseIn(invitation ?? document.body, "Role", "family");
  expect(invitation?.textContent).not.toContain(noLibraryChosen);
});

it("marks a role that reaches no library in Roles, and its dialog says what to do", async () => {
  const answers = {
    "GET /users": [200, { users: [] }],
    "GET /roles": [200, roles],
    "GET /libraries": [200, { libraries: [] }],
    "GET /invitations": [200, { invitations: [] }],
  } as const;
  mounted = await mount(withServices(<Users />, servedBy(answers)));
  const rowOf = (name: string): Element | undefined =>
    [...(mounted?.container.querySelectorAll("li.grid-list__row") ?? [])].find(
      (row) => row.querySelector("button")?.textContent.includes(name) === true,
    );
  expect(rowOf("Can watch")?.querySelectorAll(anyButton)).toHaveLength(2);
  expect(rowOf("Administrator")?.querySelectorAll(anyButton)).toHaveLength(1);
  await click(rowOf("Can watch")?.querySelector("button") ?? null);
  expect(mounted.container.querySelector("dialog")?.textContent).toContain(noLibraryTicked);
  mounted.unmount();
  mounted = await mount(withServices(<Users />, servedBy(answers)));
  await click(rowOf("Administrator")?.querySelector("button") ?? null);
  expect(mounted.container.querySelector("dialog")?.textContent).not.toContain(noLibraryTicked);
});

it("says on a person's page whether they have used their link", async () => {
  const served = (hasPassword: boolean): Services =>
    servedBy({
      "GET /me": me(1),
      "GET /users/5": [
        200,
        {
          user: { id: 5, name: "Dan", role: "user", hasPassword },
        },
      ],
      "GET /users/5/devices": [200, { devices: [] }],
      "GET /roles": [200, roles],
    });
  mounted = await mount(withServices(<UserPage userId={5} />, served(true)));
  expect(mounted.container.textContent).toContain("Has a password");
  mounted.unmount();
  mounted = await mount(withServices(<UserPage userId={5} />, served(false)));
  expect(mounted.container.textContent).toContain("Has not used their link yet");
});

it("says on a person's page whether they have a password, and nothing of their watching (D643 §7)", async () => {
  const services = servedBy({
    "GET /me": me(1),
    "GET /users/5": [200, { user: { id: 5, name: "Dan", role: "user", hasPassword: true } }],
    "GET /users/5/devices": [200, { devices: [] }],
    "GET /roles": [200, roles],
  });
  mounted = await mount(withServices(<UserPage userId={5} />, services));
  const status = [...mounted.container.querySelectorAll("p")].find((each) =>
    each.textContent.startsWith("Has a password"),
  );
  expect(status?.textContent).toBe("Has a password");
  expect(mounted.container.textContent).not.toContain("watched");
});

it("removes a person once the admin confirms, and goes back to everyone (S40)", async () => {
  const heard: Heard[] = [];
  const { page, services } = await mountPerson(1, heard);
  mounted = page;
  expect(mounted.container.textContent).toContain(noLibraryChosen);
  await click(buttonWithText(mounted.container, "Remove Dan…"));
  expect(mounted.container.textContent).toContain("Dan is signed out everywhere at once");
  expect(heard.some((each) => each.methodAndPath === "DELETE /users/5")).toBe(false);
  await click(buttonWithText(mounted.container, "Remove them"));
  expect(heard.some((each) => each.methodAndPath === "DELETE /users/5")).toBe(true);
  expect(services.navigation.route()).toEqual({ screen: "users" });
});

it("offers no removal on the admin's own page", async () => {
  mounted = (await mountPerson(5)).page;
  expect(buttonWithText(mounted.container, "Remove Dan…")).toBeUndefined();
});

// A library's page is where a person given no library lands (D722): they are told they have not
// been given one, not that none is made; an admin, who reaches every library, that none is.
it("tells someone given no library why their list is empty", async () => {
  const noLibraries = { "GET /libraries": [200, { libraries: [] }] } as const;
  const page = (isAdmin: boolean): JSX.Element => (
    <IsAdminContext value={isAdmin}>
      <LibraryBrowse
        library={undefined}
        view={undefined}
        folder={undefined}
        sort={undefined}
        query=""
      />
    </IsAdminContext>
  );
  mounted = await mount(withServices(page(false), servedBy(noLibraries)));
  await settleUntil(() => mounted?.container.querySelector(".browse__empty") !== null);
  expect(mounted.container.textContent).toContain("You have not been given any library yet");
  mounted.unmount();
  mounted = await mount(withServices(page(true), servedBy(noLibraries)));
  await settleUntil(() => mounted?.container.querySelector(".browse__empty") !== null);
  expect(mounted.container.textContent).toContain("No libraries have been made yet");
});

/** Seven devices of Dan's, more than a person's page shows before All devices. */
const sevenDevices = Array.from({ length: 7 }, (_, at) => ({
  id: 10 + at,
  name: `Device ${String(at + 1)}`,
  platform: "web",
  addedAtMs: 0,
  lastUsedAtMs: 0,
  isSignedIn: true,
  isByCode: false,
  isThisDevice: false,
}));

/** The text field labelled label on a page. */
function fieldLabelled(page: Element, label: string): Element | null | undefined {
  const found = [...page.querySelectorAll("label")].find((each) =>
    each.textContent.startsWith(label),
  );
  // A TextField's label names its input by id; a SavedField's holds it.
  return found !== undefined && found.htmlFor !== ""
    ? page.querySelector(`#${CSS.escape(found.htmlFor)}`)
    : found?.querySelector("input");
}

// ui-audit-2026-11-04.md §3, A person: as Your account, five devices and All devices, the actions
// in a header row; and each setting saved at once (the owner, 2026-11-04, Q5).
it("shows a person's five latest devices with All devices, their actions in a row under their name, and saves their name and note at once", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <UserPage userId={5} />,
      servedBy(
        {
          "GET /me": me(1),
          "GET /users/5": [
            200,
            {
              user: { id: 5, name: "Dan", role: "user", hasPassword: true },
            },
          ],
          "GET /users/5/devices": [200, { devices: sevenDevices }],
          "GET /roles": [200, roles],
          "PUT /users/5": [200, { isAwayKeyDropped: false }],
          "PUT /users/5/admin-note": [204, null],
        },
        heard,
      ),
    ),
  );
  const page = mounted.container;
  expect([...page.querySelectorAll(".your-devices__name")].map((name) => name.textContent)).toEqual(
    ["Device 1", "Device 2", "Device 3", "Device 4", "Device 5"],
  );
  expect(page.querySelector(".your-devices__all summary")?.textContent).toBe("All devices (7)");
  // The actions sit in one row straight under the name, before the settings.
  const row = page.querySelector(".page__header + p + .person__actions");
  expect([...(row?.querySelectorAll("button") ?? [])].map((button) => button.textContent)).toEqual([
    "New reset password link",
    "Remove Dan…",
  ]);
  expect(buttonWithText(page, "Rename")).toBeUndefined();
  const name = fieldLabelled(page, "Name");
  await enter(name, "Daniel");
  await fire(name, new FocusEvent("focusout", { bubbles: true }));
  await fire(name, new FocusEvent("focusout", { bubbles: true }));
  expect(
    heard.filter((each) => each.methodAndPath === "PUT /users/5").map((each) => each.body),
  ).toEqual([{ name: "Daniel" }]);
  expect(name?.closest("form")?.querySelector("output.status-line--success")?.textContent).toBe(
    "Saved",
  );
  const note = fieldLabelled(page, "Note");
  await enter(note, "my brother");
  await submit(note?.closest("form"));
  expect(heard.find((each) => each.methodAndPath === "PUT /users/5/admin-note")?.body).toEqual({
    adminNote: "my brother",
  });
});

// D538 §4: the role is the pop-up chooser, and its Saved stays when the page is read again after
// it, the chooser on the role chosen; it was drawn anew from loading, losing both.
it("a person's role is chosen in the pop-up chooser and says Saved beside it, which stays while the page is read again", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <UserPage userId={5} />,
      servedBy(
        {
          "GET /me": me(1),
          "GET /users/5": [
            200,
            {
              user: { id: 5, name: "Dan", role: "user", hasPassword: true },
            },
          ],
          "GET /users/5/devices": [200, { devices: [] }],
          "GET /roles": [200, roles],
          "PUT /users/5/role": [204, null],
        },
        heard,
      ),
    ),
  );
  const page = mounted.container;
  expect(page.querySelector("select")).toBeNull();
  await chooseIn(page, "Role", "family");
  await settleAnswers();
  expect(heard.find((each) => each.methodAndPath === "PUT /users/5/role")?.body).toEqual({
    role: "family",
  });
  expect(heard.filter((each) => each.methodAndPath === "GET /users/5").length).toBeGreaterThan(0);
  const chooser = [...page.querySelectorAll(".route-chooser")].find(
    (each) => each.querySelector(".route-chooser__field")?.textContent === "Role",
  );
  expect(chooser?.querySelector("[aria-haspopup]")?.textContent).toContain("family");
  expect(chooser?.parentElement?.querySelector("output.status-line--success")?.textContent).toBe(
    "Saved",
  );
});

it("a person's page asks once: its first read carries their devices and the roles, and who is signed in is the shell's (the client-server audit's finding 10)", async () => {
  const heard: Heard[] = [];
  const dan = {
    user: { id: 5, name: "Dan", role: "user", hasPassword: true },
  };
  const person = (query: URLSearchParams): Answer =>
    query.get("sections") === "true"
      ? [200, { ...dan, sections: { devices: { devices: [] }, roles } }]
      : [200, dan];
  const services = servedBy({ "GET /users/5": person }, heard);
  const signedIn: SignedInMe["me"] = {
    state: "loaded",
    value: {
      id: 1,
      name: "someone",
      role: "admin",
      isAdmin: true,
      rights: ["browse", "signOut", "administer"],
      canManageAccount: true,
      canHostWatchTogether: true,
      canLinkTrakt: false,
      hasNoLibrary: false,
    },
  };
  mounted = await mount(
    withServices(
      <MeContext value={{ me: signedIn, readMeAgain: ignore, keepMe: ignore }}>
        <UserPage userId={5} />
      </MeContext>,
      services,
    ),
  );
  expect(mounted.container.textContent).toContain("Has a password");
  expect(mounted.container.textContent).toContain(noLibraryChosen);
  expect(heard.map((each) => `${each.methodAndPath}${each.query ?? ""}`)).toEqual([
    "GET /users/5?sections=true",
  ]);
});

// The late-redraws audit's finding 12, 2026-11-28: Devices was drawn under the person's Loading,
// and their head, landing, pushed it down.
it("draws a person's page as one Loading until its first read lands, no Devices heading under it", async () => {
  mounted = await mount(
    withServices(
      <UserPage userId={5} />,
      servedBy({ "GET /users/5": [unanswered], "GET /me": [unanswered] }),
    ),
  );
  expect([...mounted.container.querySelectorAll("h2")].map((each) => each.textContent)).toEqual([]);
});

it("the Users page's first read carries the roles, so it asks for the accounts and the invitations alone (the client-server audit's finding 10)", async () => {
  const heard: Heard[] = [];
  const everyone = (query: URLSearchParams): Answer =>
    query.get("sections") === "true"
      ? [200, { users: [], sections: { roles } }]
      : [200, { users: [] }];
  const answers = {
    "GET /users": everyone,
    "GET /libraries": [200, { libraries: [] }],
    "GET /invitations": [200, { invitations: [] }],
  } as const;
  mounted = await mount(withServices(<Users />, servedBy(answers, heard)));
  expect(mounted.container.textContent).toContain("Can watch");
  expect(
    heard
      .map((each) => `${each.methodAndPath}${each.query ?? ""}`)
      .filter((each) => !each.startsWith("GET /libraries"))
      .sort(),
  ).toEqual(["GET /invitations?limit=500", "GET /users?limit=500&sections=true"]);
});
