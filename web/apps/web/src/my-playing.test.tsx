// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { OwnSession } from "@orpheum/sdk/live-messages";
import { act, type JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { adoptOwnSession, loseOwnSession, useOwnSessionTaken } from "./my-playing.ts";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const handed: OwnSession = { sessionId: 4, membershipCredential: "handed" };

function Led(props: { readonly handed: OwnSession | undefined }): JSX.Element {
  const own = useOwnSessionTaken(props.handed);
  return <output>{own === undefined ? "none" : own.membershipCredential}</output>;
}

function led(): string | null | undefined {
  return mounted?.container.querySelector("output")?.textContent;
}

it("leads the own session taken over here in place of the one handed, and none once taken away (D872 §3, §5)", async () => {
  mounted = await mount(<Led handed={handed} />);
  expect(led()).toBe("handed");
  act(() => {
    adoptOwnSession({ sessionId: 12, membershipCredential: "taken" });
  });
  expect(led()).toBe("taken");
  act(() => {
    loseOwnSession(12);
  });
  expect(led()).toBe("handed");
  act(() => {
    loseOwnSession(4);
  });
  expect(led()).toBe("none");
});
