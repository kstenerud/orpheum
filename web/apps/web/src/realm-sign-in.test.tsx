// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { RealmSignIn } from "./realm-sign-in.tsx";
import { enter, mount, submit, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** What the form's problem says once a sign-in with name is sent and refused as wrong. */
async function wrongSaidAfter(name: string): Promise<string | undefined> {
  mounted = await mount(
    <RealmSignIn
      rememberedRealm={undefined}
      isSending={false}
      problem="wrong"
      onSubmit={() => undefined}
    />,
  );
  const container = mounted.container;
  await enter(container.querySelector('input[name="realm"]'), "household");
  await enter(container.querySelector('input[name="name"]'), name);
  await enter(container.querySelector('input[type="password"]'), "a password");
  await submit(container.querySelector("form"));
  const said = container.querySelector('[role="alert"]')?.textContent ?? undefined;
  mounted.unmount();
  mounted = undefined;
  return said;
}

it("says a wrong sign-in as one, and after an email address that the server asks for its own username (D738 §4)", async () => {
  expect(await wrongSaidAfter("dan")).toBe(
    "The household, username or password is wrong, or the server can't be reached right now.",
  );
  expect(await wrongSaidAfter("dan@example.com")).toBe(
    "The household, username or password is wrong. Your server asks for the username its admin gave you, not an email address.",
  );
});
