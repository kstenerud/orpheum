// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { usePickerHosts } from "./file-picker-hosts.ts";
import type { LibraryNode } from "./nodes-read.ts";
import { RepointDialog } from "./repoint-root.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleAnswers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";
import type { Place } from "./node-folders.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A dry run of a repoint that would move two files and refuses nothing. */
const cleanReport = {
  livePlaceCount: 2,
  removedPlaceCount: 0,
  examples: [],
  roots: [],
  libraries: [],
  isCrossNode: false,
  targetState: "readable",
  targetFolders: [],
  conflictCount: 0,
  conflictExamples: [],
  lookAlikeCount: 0,
  refusals: [],
};

const places = [
  { nodeName: "devnas", path: "/media/films" },
  { nodeName: "devnas", path: "/mnt/films" },
  { nodeName: "attic", path: "/films" },
];

/** A connected node giving the folders at paths. */
function node(name: string, paths: readonly string[]): LibraryNode {
  return {
    name,
    isConnected: true,
    rootPaths: [...paths],
    roots: paths.map((path) => ({ path, isOpen: true, isSystem: false })),
  };
}

const nodes = [node("devnas", ["/media/films", "/mnt/films"]), node("attic", ["/films"])];

/** The dialog with the nodes as the picker's hosts, read through the page's api (usePickerHosts). */
function HostedDialog(
  props: Omit<Parameters<typeof RepointDialog>[0], "hosts" | "places">,
): JSX.Element {
  const hosts = usePickerHosts(nodes, { isListingFiles: false });
  return <RepointDialog {...props} places={places} hosts={hosts} />;
}

/**
 * Chooses the folder of the machine named in the file picker: opened, at the folder's own place, up
 * to the machines, into the machine's one folder, and used.
 */
async function chooseAtTheMachines(container: HTMLElement, machine: string): Promise<void> {
  await click(buttonWithText(container, "Choose a folder inside one…"));
  await settleAnswers();
  const picker = container.querySelector<HTMLElement>(".file-picker");
  expect(picker?.querySelector(".file-picker__path")).toHaveProperty(
    "value",
    "devnas:/media/films",
  );
  await click(picker?.querySelector('.file-picker__up [role="button"]'));
  await click(picker?.querySelector('.file-picker__up [role="button"]'));
  await click(picker?.querySelector(`[data-row-key="${machine}"]`));
  await settleAnswers();
  // The path field says the place Use gives (D883).
  expect(picker?.querySelector(".file-picker__path")).toHaveProperty("value", `${machine}:/films`);
  await click(picker?.querySelector(".file-picker__use"));
}

/** Mounts the dialog for /media/films on devnas, the server answering each dry run in turn. */
async function mountDialog(
  reports: readonly unknown[],
  moves: Place[],
  heard: Heard[] = [],
): Promise<Mounted> {
  return await mount(
    withServices(
      <HostedDialog
        from={{ nodeName: "devnas", path: "/media/films" }}
        onRepoint={(to) => moves.push(to)}
        onClose={() => undefined}
      />,
      servedBy(
        {
          "POST /repoints/preview": reports.map((report) => [200, report] as const),
          "GET /nodes/devnas/folders": [
            200,
            { path: "/media/films", state: "readable", folders: [] },
          ],
          "GET /nodes/attic/folders": [200, { path: "/films", state: "readable", folders: [] }],
        },
        heard,
      ),
    ),
  );
}

describe("saying a folder moved (D429 §2)", () => {
  it("offers the other folders, checks the move with a dry run, and moves it only once checked and confirmed", async () => {
    const moves: Place[] = [];
    const heard: Heard[] = [];
    mounted = await mountDialog([cleanReport], moves, heard);
    // It starts at the first other folder; another is chosen in the picker, on another machine.
    expect(mounted.container.querySelector("output")?.textContent).toBe("devnas:/mnt/films");
    await chooseAtTheMachines(mounted.container, "attic");
    expect(mounted.container.querySelector("output")?.textContent).toBe("attic:/films");
    expect(mounted.container.textContent).not.toContain("Use the new place");
    await click(buttonWithText(mounted.container, "Check what moves"));
    await settleAnswers();
    const previews = heard.filter((each) => each.methodAndPath === "POST /repoints/preview");
    expect(previews.map((each) => each.body)).toEqual([
      { nodeName: "devnas", path: "/media/films", newNodeName: "attic", newPath: "/films" },
    ]);
    expect(mounted.container.textContent).toContain("2 files and folders move there");
    expect(moves).toEqual([]);
    await click(buttonWithText(mounted.container, "Use the new place"));
    expect(moves).toEqual([{ nodeName: "attic", path: "/films" }]);
  });

  it("says which of the library folders that move with it are removed from their library (D671)", async () => {
    const withFolders = {
      ...cleanReport,
      roots: [
        {
          libraryId: 1,
          libraryName: "Cinema",
          path: "/media/films",
          newPath: "/films",
          isLive: true,
        },
        {
          libraryId: 2,
          libraryName: "Extra",
          path: "/media/films/shorts",
          newPath: "/films/shorts",
          isLive: false,
        },
      ],
    };
    mounted = await mountDialog([withFolders], []);
    await click(buttonWithText(mounted.container, "Check what moves"));
    await settleAnswers();
    const lines = [...mounted.container.querySelectorAll("output li")].map(
      (line) => line.textContent,
    );
    expect(lines).toEqual([
      "Cinema's folder /media/films becomes /films",
      "Extra's removed folder /media/films/shorts becomes /films/shorts, and stays removed",
    ]);
  });

  it("offers no move when the dry run refuses it, and shows what is in the way", async () => {
    const moves: Place[] = [];
    const refused = {
      ...cleanReport,
      refusals: ["targetHoldsKnown"],
      conflictCount: 7,
      conflictExamples: ["/mnt/films/Arkon.mkv"],
    };
    mounted = await mountDialog([refused], moves);
    await click(buttonWithText(mounted.container, "Check what moves"));
    await settleAnswers();
    const text = mounted.container.textContent;
    expect(mounted.container.querySelector(".status-line--problem")?.textContent).toContain(
      "It cannot move: files are already known at the new place, and a move never merges into them.",
    );
    expect(text).toContain("a move never merges into them");
    expect(text).toContain("7 in all");
    expect(text).toContain("/mnt/films/Arkon.mkv");
    expect(text).not.toContain("Use the new place");
  });

  it("forgets the check when another place is chosen", async () => {
    const moves: Place[] = [];
    const refused = { ...cleanReport, refusals: ["targetHoldsKnown"], conflictCount: 1 };
    mounted = await mountDialog([refused], moves);
    await click(buttonWithText(mounted.container, "Check what moves"));
    await settleAnswers();
    expect(mounted.container.textContent).toContain("It cannot move");
    await chooseAtTheMachines(mounted.container, "attic");
    expect(mounted.container.textContent).not.toContain("It cannot move");
    expect(mounted.container.textContent).not.toContain("Use the new place");
  });

  // The owner, 2026-12-24: moving a folder's records is destructive, so its Move is red, and the
  // confirm is the one confirm, with the dry run's report as its body (D822 §6).
  it("asks in the one confirm once the dry run refuses nothing, in the dialog's place, its report the body, Keep it where it is plain and first, Use the new place red (D822 §6)", async () => {
    const moves: Place[] = [];
    let closed = 0;
    mounted = await mount(
      withServices(
        <RepointDialog
          from={{ nodeName: "devnas", path: "/media/films" }}
          places={places}
          hosts={[]}
          onRepoint={(to) => moves.push(to)}
          onClose={() => {
            closed += 1;
          }}
        />,
        servedBy({ "POST /repoints/preview": [[200, cleanReport]] }),
      ),
    );
    await click(buttonWithText(mounted.container, "Check what moves"));
    await settleAnswers();
    const dialogs = mounted.container.querySelectorAll("dialog");
    expect(dialogs).toHaveLength(1);
    const asked = mounted.container.querySelector<HTMLElement>('dialog[role="alertdialog"]');
    expect(asked?.getAttribute("aria-label")).toBe("Move this folder to devnas:/mnt/films?");
    expect(asked?.textContent).toContain("2 files and folders move there");
    const choices = [...(asked?.querySelectorAll("button") ?? [])].map((button) => [
      button.textContent,
      button.className,
    ]);
    expect(choices).toEqual([
      ["Keep it where it is", ""],
      ["Use the new place", "irreversible"],
    ]);
    await click(buttonWithText(asked ?? mounted.container, "Keep it where it is"));
    expect(moves).toEqual([]);
    expect(closed).toBe(1);
  });

  it("keeps the latest check's answer when an earlier one comes back after it", async () => {
    const refused = { ...cleanReport, refusals: ["targetHoldsKnown"], conflictCount: 1 };
    const answered = (report: unknown): Response =>
      new Response(JSON.stringify(report), { headers: { "Content-Type": "application/json" } });
    let answerTheFirst: (response: Response) => void = () => undefined;
    let previews = 0;
    const services = testServices(undefined, "/browse?library=1", async (request) => {
      await request.text();
      previews += 1;
      return previews === 1
        ? await new Promise<Response>((resolve) => (answerTheFirst = resolve))
        : answered(refused);
    });
    mounted = await mount(
      withServices(
        <RepointDialog
          from={{ nodeName: "devnas", path: "/media/films" }}
          places={places}
          hosts={[]}
          onRepoint={() => undefined}
          onClose={() => undefined}
        />,
        services,
      ),
    );
    await click(buttonWithText(mounted.container, "Check what moves"));
    await click(buttonWithText(mounted.container, "Check what moves"));
    await settleAnswers();
    expect(mounted.container.textContent).toContain("It cannot move");
    answerTheFirst(answered(cleanReport));
    await settleAnswers();
    expect(previews).toBe(2);
    expect(mounted.container.textContent).toContain("It cannot move");
    expect(mounted.container.textContent).not.toContain("Use the new place");
  });
});
