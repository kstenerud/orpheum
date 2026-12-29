// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { foldersLookedAtMost, type HostFinding, useFoldersFound } from "./file-picker-finding.ts";
import type { FoundFolders, PickerHost } from "./file-picker-state.ts";
import { mount, settleUntil } from "./test-dom.tsx";
import { machine } from "./test-file-picker.ts";

// file-picker.md §6: the machines' folders, walked once search is first turned on and kept until the
// picker closes.

/** The findings the hook gives, read after each draw. */
interface Seen {
  readonly findings: readonly HostFinding[];
  readonly onSeen: (findings: readonly HostFinding[]) => void;
}

/** A component that draws nothing and gives what the hook gives to onSeen. */
function Probe({
  hosts,
  isStarted,
  onSeen,
}: {
  readonly hosts: readonly PickerHost[];
  readonly isStarted: boolean;
  readonly onSeen: (findings: readonly HostFinding[]) => void;
}): null {
  onSeen(useFoldersFound(hosts, isStarted));
  return null;
}

/** What the probe last gave, kept as it gives it. */
function watched(): Seen {
  let latest: readonly HostFinding[] = [];
  return {
    get findings() {
      return latest;
    },
    onSeen: (findings) => {
      latest = findings;
    },
  };
}

/** A machine whose walk gives pages in turn, the signal it was given kept in signals. */
function walking(
  name: string,
  pages: readonly (FoundFolders | Error)[],
  signals: AbortSignal[] = [],
): PickerHost {
  return machine(
    name,
    {},
    {
      async *folders(signal) {
        signals.push(signal);
        for (const page of pages) {
          await Promise.resolve();
          if (page instanceof Error) {
            throw page;
          }
          yield page;
        }
      },
    },
  );
}

describe("the machines' folders found for search (file-picker.md §6)", () => {
  it("walks nothing until search is turned on, then each machine that answers, until the picker closes", async () => {
    const seen = watched();
    const signals: AbortSignal[] = [];
    const nas = walking(
      "nas",
      [
        { paths: ["/tank/media"], unreadCount: 1, isDone: false },
        { paths: ["/tank/media/Arkon"], unreadCount: 2, isDone: true },
      ],
      signals,
    );
    const { folders } = nas;
    if (folders === undefined) {
      throw new Error("the walking machine has no folders");
    }
    const attic = machine("attic", {}, { isAnswering: false, folders });
    const noWalk = machine("old", {});
    const hosts = [nas, attic, noWalk];
    const off = await mount(<Probe hosts={hosts} isStarted={false} onSeen={seen.onSeen} />);
    expect(seen.findings).toEqual([]);
    expect(signals).toEqual([]);
    off.unmount();

    const on = await mount(<Probe hosts={hosts} isStarted={true} onSeen={seen.onSeen} />);
    await settleUntil(() => seen.findings[0]?.state === "done");
    expect(seen.findings).toEqual([
      {
        hostName: "nas",
        paths: ["/tank/media", "/tank/media/Arkon"],
        unreadCount: 3,
        state: "done",
      },
      { hostName: "attic", paths: [], unreadCount: 0, state: "notAnswering" },
    ]);
    expect(signals).toHaveLength(1);
    on.unmount();
    expect(signals[0]?.aborted).toBe(true);
  });

  it("keeps what a walk found before it failed, the machine then not answering", async () => {
    const seen = watched();
    const nas = walking("nas", [
      { paths: ["/tank/media/Metropolis"], unreadCount: 0, isDone: false },
      new Error("the node is not answering"),
    ]);
    const mounted = await mount(<Probe hosts={[nas]} isStarted={true} onSeen={seen.onSeen} />);
    await settleUntil(() => seen.findings[0]?.state === "notAnswering");
    expect(seen.findings[0]?.paths).toEqual(["/tank/media/Metropolis"]);
    mounted.unmount();
  });

  it("stops a machine's walk at the most folders it looks at", async () => {
    const seen = watched();
    const page = (from: number): FoundFolders => ({
      paths: Array.from({ length: 60_000 }, (_, at) => `/tank/media/${String(from + at)}`),
      unreadCount: 0,
      isDone: false,
    });
    const signals: AbortSignal[] = [];
    const nas = walking("nas", [page(0), page(60_000), page(120_000)], signals);
    const mounted = await mount(<Probe hosts={[nas]} isStarted={true} onSeen={seen.onSeen} />);
    await settleUntil(() => seen.findings[0]?.state === "cut");
    expect(seen.findings[0]?.paths).toHaveLength(foldersLookedAtMost);
    expect(seen.findings[0]?.paths.at(-1)).toBe(`/tank/media/${String(foldersLookedAtMost - 1)}`);
    mounted.unmount();
  });
});
