// SPDX-License-Identifier: MPL-2.0

/**
 * The People page's lists in a narrow container, as a real browser lays them out with its
 * stylesheets (D833): a long note stays under its name, the cells stacked and none hidden, and
 * nothing reaches past the container.
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { Section } from "./section.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { Users, UsersList } from "./users.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const longNote =
  "my wife's cousin from the other side of the family who stays with us every summer and watches the same films";

it("stacks a long note under its name in a 360 px container, with no sideways overflow", async () => {
  mounted = await mount(
    <div id="narrow" style={{ width: "360px" }}>
      {withServices(
        <Section heading="Accounts">
          <UsersList
            accounts={[
              { id: 5, name: "cousin", role: "user", adminNote: longNote, hasPassword: true },
            ]}
          />
        </Section>,
        servedBy({}),
      )}
    </div>,
  );
  const narrow = mounted.container.querySelector("#narrow");
  const cells = [...mounted.container.querySelectorAll(".grid-list__cell")];
  const name = cells.find((each) => each.textContent === "cousin")?.getBoundingClientRect();
  const note = cells.find((each) => each.textContent === longNote)?.getBoundingClientRect();
  if (narrow === null || name === undefined || note === undefined) {
    throw new Error("the page drew no name or note");
  }
  expect(note.top).toBeGreaterThanOrEqual(name.bottom - 1);
  expect(note.left).toBeCloseTo(name.left, 0);
  expect(note.right).toBeLessThanOrEqual(narrow.getBoundingClientRect().right + 1);
  expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
});

it("draws Invite someone, the page's main button, in the accent, apart from Create account (D833, ui.md rule 9)", async () => {
  mounted = await mount(
    withServices(
      <Users />,
      servedBy({
        "GET /users": [200, { users: [] }],
        "GET /roles": [200, { roles: [] }],
        "GET /libraries": [200, { libraries: [] }],
        "GET /invitations": [200, { invitations: [] }],
      }),
    ),
  );
  const button = (label: string): HTMLButtonElement | undefined =>
    [...(mounted?.container.querySelectorAll("button") ?? [])].find(
      (each) => each.textContent === label,
    );
  await settleUntil(() => button("Create account") !== undefined);
  const invite = button("Invite someone");
  const create = button("Create account");
  if (invite === undefined || create === undefined) {
    throw new Error("the page drew no Invite someone or Create account");
  }
  const accent = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-accent")
    .trim();
  const probe = document.createElement("div");
  probe.style.backgroundColor = accent;
  document.body.append(probe);
  const accentDrawn = getComputedStyle(probe).backgroundColor;
  probe.remove();
  expect(getComputedStyle(invite).backgroundColor).toBe(accentDrawn);
  expect(getComputedStyle(create).backgroundColor).not.toBe(accentDrawn);
});
