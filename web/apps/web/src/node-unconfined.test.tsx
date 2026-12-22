// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { afterEach, expect, it } from "vitest";

import { NodeUnconfinedLeave } from "./node-unconfined.tsx";
import {
  buttonWithText,
  click,
  mount,
  politeNotices,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const locked: components["schemas"]["SystemNodeBody"] = {
  name: "nas",
  connection: "locked",
  isConnected: false,
  isServersBuild: false,
  uid: 0,
  gid: 0,
  confinement: [
    { mechanism: "landlock", isInForce: false, causeCode: "disabledAtBoot" },
    { mechanism: "seccomp", isInForce: true },
  ],
  disks: [],
  devices: [],
  stuck: [],
};

it("shows a locked machine's risk, and an admin's explicit leave to run it unconfined, confirmed first (D450 §1)", async () => {
  const heard: Heard[] = [];
  let changes = 0;
  mounted = await mount(
    withServices(
      <NodeUnconfinedLeave
        node={locked}
        onChanged={() => {
          changes += 1;
        }}
      />,
      servedBy({ "PUT /nodes/nas/unconfined": [204, null] }, heard),
    ),
  );
  const container = mounted.container;
  expect(container.textContent).toContain("This machine is locked");
  expect(container.textContent).toContain("A film made to attack FFmpeg could");
  // How the machine stands, not a failure of anything done: told politely, in the yellow.
  expect(politeNotices(container).join(" ")).toContain("This machine is locked");
  expect(container.querySelector('[role="alert"]')).toBeNull();
  await click(buttonWithText(container, "Run without confinement…"));
  expect(heard).toEqual([]);
  await click(buttonWithText(container, "Accept the risk and run it"));
  expect(heard.map((each) => each.methodAndPath)).toEqual(["PUT /nodes/nas/unconfined"]);
  expect(changes).toBe(1);
});

it("says who let a machine run unconfined and when (D450 §1)", async () => {
  mounted = await mount(
    withServices(
      <NodeUnconfinedLeave
        node={{
          ...locked,
          connection: "connected",
          isConnected: true,
          unconfinedLeave: { acceptedBy: "karl", acceptedAtMs: 1_790_000_000_000 },
        }}
      />,
      servedBy({}),
    ),
  );
  expect(politeNotices(mounted.container).join(" ")).toContain(
    "Runs without confinement: karl accepted the risk on",
  );
  expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
});

it("shows nothing for a machine that is neither locked nor let run unconfined", async () => {
  mounted = await mount(
    withServices(
      <NodeUnconfinedLeave node={{ ...locked, connection: "connected", isConnected: true }} />,
      servedBy({}),
    ),
  );
  expect(mounted.container.textContent).toBe("");
});
