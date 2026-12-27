// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";
import "./people-words.ts";

import { afterEach, expect, it } from "vitest";

import { Account } from "./account.tsx";
import { SignInFailures } from "./sign-in-failures.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { UserPage } from "./user.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const failed = {
  signInFailures: 3,
  lastSignInFailureAtMs: 1_790_000_000_000,
  lastSignInFailureAddress: "192.0.2.1",
};

it("tells the person of the sign-ins that failed since their last, the last's address, and what to do (D861 §5)", async () => {
  mounted = await mount(<SignInFailures account={failed} />);
  const text = mounted.container.textContent;
  expect(text).toContain(
    "Sign-ins to your account with a wrong password since you last signed in: 3.",
  );
  expect(text).toContain("from 192.0.2.1");
  expect(text).toContain("change your password");
});

it("tells an admin of a person's failed sign-ins by the person's name (D861 §5)", async () => {
  mounted = await mount(<SignInFailures account={failed} name="partner" />);
  expect(mounted.container.textContent).toContain(
    "Sign-ins as partner with a wrong password since partner last signed in: 3.",
  );
});

it("says nothing while no sign-in failed", async () => {
  mounted = await mount(<SignInFailures account={{}} />);
  expect(mounted.container.textContent).toBe("");
});

it("is on the person's own account page, in their words (D861 §5)", async () => {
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
            ...failed,
          },
        ],
        "GET /libraries": [200, { libraries: [] }],
      }),
    ),
  );
  const page = mounted.container;
  await settleUntil(() => page.querySelector(".sign-in-failures") !== null);
  expect(page.querySelector(".sign-in-failures")?.textContent).toContain(
    "Sign-ins to your account with a wrong password since you last signed in: 3.",
  );
});

it("is on the person's page an admin reads, by their name (D861 §5)", async () => {
  mounted = await mount(
    withServices(
      <UserPage userId={5} />,
      servedBy({
        "GET /me": [
          200,
          {
            id: 1,
            name: "owner",
            role: "admin",
            isAdmin: true,
            rights: ["browse", "signOut", "administer"],
          },
        ],
        "GET /users/5": [200, { user: { id: 5, name: "Dan", role: "user", ...failed } }],
        "GET /users/5/devices": [200, { devices: [] }],
        "GET /roles": [200, { capabilities: [], roles: [] }],
      }),
    ),
  );
  const page = mounted.container;
  await settleUntil(() => page.querySelector(".sign-in-failures") !== null);
  expect(page.querySelector(".sign-in-failures")?.textContent).toContain(
    "Sign-ins as Dan with a wrong password since Dan last signed in: 3.",
  );
});
