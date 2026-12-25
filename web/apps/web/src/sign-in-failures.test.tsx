// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";
import "./people-words.ts";

import { afterEach, expect, it } from "vitest";

import { SignInFailures } from "./sign-in-failures.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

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
