// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { NodeDevices, NodeFaults, NodesWork, QueueHealth } from "./system-work.tsx";
import {
  buttonWithText,
  click,
  enter,
  fire,
  mount,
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

it("shows how many of each kind of job wait, since when, and what failed in the last day (D233 §8)", async () => {
  mounted = await mount(
    withServices(
      <QueueHealth
        queue={[
          {
            kind: "readThrough",
            queuedCount: 3,
            oldestQueuedAtMs: 1_790_000_000_000,
            failedLastDayCount: 0,
          },
          { kind: "makeChunks", queuedCount: 0, failedLastDayCount: 2 },
        ]}
      />,
      servedBy({}),
    ),
  );
  const text = mounted.container.textContent;
  expect(text).toContain("Reading a video through 3 waiting since");
  expect(text).toContain("2 failed in the last day");
  expect(text).not.toContain("0 failed");
});

it("draws only the kinds of job with work waiting or failed, and nothing when none has (ruling K3, D831)", async () => {
  mounted = await mount(
    withServices(
      <QueueHealth
        queue={[
          { kind: "readThrough", queuedCount: 0, failedLastDayCount: 0 },
          { kind: "makeChunks", queuedCount: 0, failedLastDayCount: 2 },
        ]}
      />,
      servedBy({}),
    ),
  );
  const rows = [...mounted.container.querySelectorAll("li")].map((each) => each.textContent);
  expect(rows).toEqual([expect.stringContaining("2 failed in the last day")]);
  expect(mounted.container.textContent).not.toMatch(/\d waiting/);
  mounted.unmount();
  mounted = await mount(
    withServices(
      <QueueHealth queue={[{ kind: "readThrough", queuedCount: 0, failedLastDayCount: 0 }]} />,
      servedBy({}),
    ),
  );
  expect(mounted.container.innerHTML).toBe("");
});

it("leaves out a machine's waiting work when none waits (the plan's answer 1.4)", async () => {
  const work = { name: "local", runningCount: 0, slotCount: 6, waitingCount: 0 };
  mounted = await mount(withServices(<NodesWork nodes={[work]} />, servedBy({})));
  expect(mounted.container.querySelector("p")?.textContent).toBe(
    "0 of 6 jobs it runs at once are running.",
  );
});

it("shows what each machine is doing, naming it only where there are two or more (D233 §8, ruling K7)", async () => {
  const local = {
    name: "local",
    runningCount: 2,
    slotCount: 6,
    waitingCount: 1,
    lastMovedAtMs: 1_790_000_000_000,
  };
  mounted = await mount(withServices(<NodesWork nodes={[local]} />, servedBy({})));
  const alone = mounted.container.querySelector("p")?.textContent ?? "";
  expect(alone).toMatch(
    /^2 of 6 jobs it runs at once are running\. 1 waiting\. Last made progress /,
  );
  expect(alone).not.toContain("local");
  mounted.unmount();
  const attic = { name: "attic", runningCount: 0, slotCount: 2, waitingCount: 0 };
  mounted = await mount(withServices(<NodesWork nodes={[local, attic]} />, servedBy({})));
  const lines = [...mounted.container.querySelectorAll("p")].map((each) => each.textContent);
  expect(lines).toEqual([
    expect.stringMatching(/^Machine: local 2 of 6 jobs/),
    "Machine: attic 0 of 2 jobs it runs at once are running.",
  ]);
  mounted.unmount();
  mounted = await mount(withServices(<NodesWork nodes={[]} />, servedBy({})));
  expect(mounted.container.innerHTML).toBe("");
});

it("shows the faults the server saw in what a machine holds (D234 §4)", async () => {
  mounted = await mount(
    withServices(
      <NodeFaults brokenInvariantCount={1} givenUpForLossesCount={undefined} />,
      servedBy({}),
    ),
  );
  expect(mounted.container.querySelector("output.needs-fixing")?.textContent).toContain(
    "1 times it held work",
  );
  mounted.unmount();
  mounted = await mount(
    withServices(
      <NodeFaults brokenInvariantCount={undefined} givenUpForLossesCount={undefined} />,
      servedBy({}),
    ),
  );
  expect(mounted.container.innerHTML).toBe("");
});

it("says how many jobs were given up after the machine lost their work too often, when any were (D640)", async () => {
  mounted = await mount(
    withServices(<NodeFaults brokenInvariantCount={0} givenUpForLossesCount={2} />, servedBy({})),
  );
  expect(mounted.container.querySelector("output.needs-fixing")?.textContent).toContain(
    "Jobs given up after this machine lost their work 5 times in a row: 2.",
  );
  mounted.unmount();
  mounted = await mount(
    withServices(<NodeFaults brokenInvariantCount={0} givenUpForLossesCount={0} />, servedBy({})),
  );
  expect(mounted.container.textContent).not.toContain("Jobs given up");
  expect(mounted.container.querySelector("output.needs-fixing")).toBeNull();
});

it("sets how many may read a disk at once, and gives it back to its kind's (D240 §5)", async () => {
  const heard: Heard[] = [];
  const services = servedBy(
    {
      "PUT /nodes/local/reader-limit": [204, null],
      "DELETE /nodes/local/reader-limit": [204, null],
    },
    heard,
  );
  mounted = await mount(
    withServices(
      <NodeDevices
        nodeName="local"
        devices={[
          {
            key: "zfs:tank",
            kind: "spinning",
            filesystem: "zfs",
            disks: ["sda", "sdb"],
            mountPaths: ["/tank"],
            readerLimit: 1,
            isReaderLimitSet: false,
          },
        ]}
      />,
      services,
    ),
  );
  const container = mounted.container;
  expect(container.textContent).toContain("1 may read it at once, as for its kind.");
  // A Stepper from 1 to 64: a number typed holds on leaving the field, and Set sends it.
  const readers = container.querySelector("input");
  expect(readers?.getAttribute("aria-label")).toBe(
    "How many may read this disk at once, from 1 to 64",
  );
  await enter(readers, "3");
  await fire(readers, new FocusEvent("focusout", { bubbles: true }));
  await click(buttonWithText(container, "Set"));
  await click(buttonWithText(container, "Use its kind's"));
  expect(heard).toEqual([
    {
      methodAndPath: "PUT /nodes/local/reader-limit",
      body: { deviceKey: "zfs:tank", readerLimit: 3 },
    },
    {
      methodAndPath: "DELETE /nodes/local/reader-limit",
      body: undefined,
      query: "?deviceKey=zfs%3Atank",
    },
  ]);
  expect(container.textContent).toContain("as for its kind.");
});
