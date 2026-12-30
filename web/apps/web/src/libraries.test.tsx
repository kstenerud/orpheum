// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { components } from "@orpheum/sdk/gen/api";
import type { JSX } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import {
  checkEveryHoursToStart,
  chosenCovering,
  CreateLibraryForm,
  hasARoot,
  withChangeDetection,
} from "./create-library.tsx";
import type { Library } from "./libraries-model.ts";
import { blankLibrary, libraryToCreate } from "./library-draft.ts";
import { rootAnswerRequest } from "./library-actions.ts";
import { LibraryManagement, RootLine } from "./library-manage.tsx";
import { withServices } from "./test-services.tsx";

type Root = components["schemas"]["RootBody"];

const ignore = (): void => undefined;

describe("libraries", () => {
  it("shows a library's roots, its files by filing, and the admin's answers when removals wait", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <LibraryManagement
          note="Asked 1 roots to scan."
          onScan={ignore}
          onAnswer={ignore}
          onDelete={ignore}
          library={{
            id: 3,
            name: "Films",
            titleCount: 0,
            kind: "film",
            metadataSource: "nfoThenTmdb",
            changeDetection: "manual",
            checkEveryHours: 6,
            isWritable: false,
            createdAtMs: 1,
            fileCountsByFiling: { listed: 40, errored: 2 },
            roots: [
              {
                nodeName: "local",
                rootPath: "/media/films",
                lastScanOutcome: "withheld",
                withheldReason: "a third of the files went",
                missingMountPaths: ["/media/films/disk1"],
                waiting: { waitingAtMs: 1, fileCount: 3, firstPaths: ["/media/films/a.mkv"] },
              },
            ],
          }}
        />,
      ),
    );
    expect(markup).toContain("local:/media/films");
    expect(markup).toContain("removals wait for you");
    expect(markup).toContain("Remove these 3 files");
    expect(markup).toContain(
      "Nothing is mounted any more at <code>/media/films/disk1</code> <button",
    );
    expect(markup).toContain("What was mounted here is gone for good");
    expect(markup).toContain("Listed: 40 · Could not be read: 2");
    expect(markup).toContain('href="/libraries/3/files"');
    expect(markup).toContain("<output>Asked 1 roots to scan.</output>");
  });

  it("says a root's last scan was partial apart from one that read everything (D669 §4)", () => {
    const line = (lastScanOutcome: Root["lastScanOutcome"]): string =>
      renderToStaticMarkup(
        withServices(
          <RootLine
            root={{
              nodeName: "local",
              rootPath: "/media/films",
              lastScanOutcome,
              missingMountPaths: [],
            }}
            onAnswer={ignore}
          />,
        ),
      );
    expect(line("partial")).toContain(
      "partly scanned; the rest will be updated automatically in a later scan",
    );
    expect(line("complete")).not.toContain("partly");
    expect(line("complete")).toContain("scanned");
  });

  it("says whether a watched library's roots are watched, with which folder above, and why not (D272 §9, D671 §11)", () => {
    const library = (changeDetection: "watch" | "manual"): JSX.Element =>
      withServices(
        <LibraryManagement
          note=""
          onScan={ignore}
          onAnswer={ignore}
          onDelete={ignore}
          library={{
            id: 3,
            name: "Films",
            titleCount: 0,
            kind: "film",
            metadataSource: "nfo",
            changeDetection,
            checkEveryHours: 6,
            isWritable: false,
            createdAtMs: 1,
            roots: [
              {
                nodeName: "nas",
                rootPath: "/tank/films",
                lastScanOutcome: "complete",
                missingMountPaths: [],
                watch: { isWatching: true, cause: "" },
              },
              {
                nodeName: "nas",
                rootPath: "/mnt/share",
                lastScanOutcome: "complete",
                missingMountPaths: [],
                watch: { isWatching: false, cause: "networkFilesystem" },
              },
              {
                nodeName: "nas",
                rootPath: "/tank/video/kids",
                lastScanOutcome: "complete",
                missingMountPaths: [],
                watch: {
                  isWatching: true,
                  cause: "",
                  folderAbove: { rootPath: "/tank/video", libraryName: "Everything" },
                },
              },
              {
                nodeName: "attic",
                rootPath: "/srv/old",
                lastScanOutcome: "",
                missingMountPaths: [],
                watch: { isWatching: false, cause: "nodeNotConnected" },
              },
              {
                nodeName: "nas",
                rootPath: "/tank/new",
                lastScanOutcome: "",
                missingMountPaths: [],
                watch: { isWatching: false, cause: "nodeHasNotSaid" },
              },
            ],
          }}
        />,
      );
    const watched = renderToStaticMarkup(library("watch"));
    expect(watched).toContain("watched for changes");
    expect(watched).toContain("Not watched: it is on a network share or a shared drive");
    expect(watched).toContain("Windows on a WSL drive");
    expect(watched).toContain("Its periodic scan finds what changes.");
    expect(watched).toContain("Watched for changes, with /tank/video of Everything above it.");
    expect(watched).toContain("Not watched: attic is not connected.");
    expect(watched).toContain(
      "Not watched yet: nas has not said whether it can watch this folder.",
    );
    const manual = renderToStaticMarkup(library("manual"));
    expect(manual).not.toContain("watched for changes");
    expect(manual).not.toContain("Not watched");
  });

  it("shows a root's scan as it runs, and offers one more after it (D236 §2, §3)", () => {
    const card = (scan: Root["scan"]): string =>
      renderToStaticMarkup(
        withServices(
          <LibraryManagement
            note=""
            onScan={ignore}
            onAnswer={ignore}
            onDelete={ignore}
            library={{
              id: 3,
              name: "Films",
              titleCount: 0,
              kind: "film",
              metadataSource: "nfoThenTmdb",
              changeDetection: "manual",
              checkEveryHours: 6,
              isWritable: false,
              createdAtMs: 1,
              roots: [
                {
                  nodeName: "local",
                  rootPath: "/media/films",
                  lastScanOutcome: "complete",
                  missingMountPaths: [],
                  ...(scan === undefined ? {} : { scan }),
                },
              ],
            }}
          />,
        ),
      );
    const idle = card(undefined);
    expect(idle).toContain("Scan now");
    expect(idle).not.toContain("Scanning");
    const listing = card({
      isListed: false,
      listedCount: 0,
      toExamineCount: 0,
      examinedCount: 0,
      isAnotherScanQueued: false,
    });
    expect(listing).toContain("Scanning… listing the folders.");
    expect(listing).toContain("Scan again when this one ends");
    const reading = card({
      isListed: true,
      listedCount: 312,
      toExamineCount: 40,
      examinedCount: 12,
      isAnotherScanQueued: true,
    });
    expect(reading).toContain("Scanning… 312 files found, 12 of 40 new or changed read.");
    expect(reading).toContain("It scans again when this one ends.");
  });

  it("offers a rescan of a library of any kind, an other one too, and shows how far it is (D357, D535 §4)", () => {
    const card = (kind: Library["kind"], rescan?: Library["rescan"]): string =>
      renderToStaticMarkup(
        withServices(
          <LibraryManagement
            note=""
            onScan={ignore}
            onRescan={ignore}
            onAnswer={ignore}
            onDelete={ignore}
            library={{
              id: 3,
              name: "Films",
              titleCount: 0,
              kind,
              metadataSource: kind === "other" ? "nfo" : "tmdb",
              changeDetection: "manual",
              checkEveryHours: 6,
              isWritable: false,
              createdAtMs: 1,
              ...(rescan === undefined ? {} : { rescan }),
            }}
          />,
        ),
      );
    expect(card("film")).toContain(">Rescan</button>");
    expect(card("series")).toContain(">Rescan</button>");
    expect(card("other")).toContain(">Rescan</button>");
    expect(card("film")).not.toContain("Rescanning");
    expect(card("film", { isScanning: true, itemCount: 0, matchedCount: 0 })).toContain(
      "Rescanning… scanning first.",
    );
    expect(card("film", { isScanning: false, itemCount: 40, matchedCount: 12 })).toContain(
      "Rescanning… 12 of 40 films and series matched again.",
    );
  });

  it("says a disk is gone by its mount point's path, and approves removals by the root's (D208)", () => {
    const root: Root = {
      nodeName: "local",
      rootPath: "/media/films",
      lastScanOutcome: "complete",
      missingMountPaths: ["/media/films/disk1", "/media/films/disk2"],
    };
    expect(rootAnswerRequest(root, { kind: "diskGone", mountPath: "/media/films/disk2" })).toEqual({
      endpoint: "/libraries/{id}/roots/mount-gone",
      body: { nodeName: "local", path: "/media/films/disk2" },
    });
    expect(rootAnswerRequest(root, { kind: "approveRemovals" })).toEqual({
      endpoint: "/libraries/{id}/roots/removals",
      body: { nodeName: "local", path: "/media/films" },
    });
    expect(rootAnswerRequest(root, { kind: "retire" })).toEqual({
      endpoint: "/libraries/{id}/roots/retire",
      body: { nodeName: "local", path: "/media/films" },
    });
    const markup = renderToStaticMarkup(
      withServices(
        <LibraryManagement
          note=""
          onScan={ignore}
          onAnswer={ignore}
          onDelete={ignore}
          library={{
            id: 3,
            name: "Films",
            titleCount: 0,
            kind: "film",
            metadataSource: "nfo",
            changeDetection: "manual",
            checkEveryHours: 6,
            isWritable: false,
            createdAtMs: 1,
            roots: [root],
          }}
        />,
      ),
    );
    expect(markup.match(/What was mounted here is gone for good/gu)).toHaveLength(2);
    expect(markup).not.toContain("Remove these");
  });

  it("asks the three questions with every answer explained, read-only by default (D184)", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <CreateLibraryForm
          draft={{ ...blankLibrary(), folders: [{ nodeName: "local", path: "/media/films" }] }}
          nodes={[
            {
              name: "local",
              isConnected: true,
              rootPaths: ["/media/films", "/media/shows"],
              roots: [],
            },
            { name: "attic", isConnected: false, rootPaths: [], roots: [] },
          ]}
          checkEveryHoursToStart={24}
          problem=""
          onDraftChange={ignore}
          onSubmit={ignore}
        />,
      ),
    );
    for (const legend of [
      "Where information comes from",
      "How changes are noticed",
      "What it holds",
    ]) {
      expect(markup).toContain(`<legend>${legend}</legend>`);
    }
    expect(markup).toContain("TMDB only; NFO files are ignored");
    expect(markup).toMatch(/type="checkbox"(?![^>]*checked)/u);
    // The folder chosen is a row naming its machine among several (file-picker.md §7, §8).
    expect(markup).toContain("<code>local:/media/films</code>");
    expect(markup).toContain('aria-label="Remove local:/media/films"');
    expect(markup).toContain(">Add a folder…</button>");
    expect(markup).not.toContain("<code>/media/shows</code>");
  });

  it("starts a library's hours at the server's newLibraryDefaultScanEveryHours and keeps them, from 1 to a week, whatever it notices changes by (D541)", () => {
    const setting = {
      key: "newLibraryDefaultScanEveryHours",
      kind: "integer" as const,
      value: 6,
      startingValue: 24,
      isModified: true,
      isImportant: false,
      section: "libraries" as const,
      description: "",
      setAtMs: 1,
    };
    expect(checkEveryHoursToStart([setting])).toBe(6);
    expect(() => checkEveryHoursToStart([])).toThrow("newLibraryDefaultScanEveryHours");
    const interval = withChangeDetection(blankLibrary(), "interval", 6);
    expect(interval.checkEveryHours).toBe(6);
    expect(
      withChangeDetection({ ...interval, checkEveryHours: 3 }, "interval", 6).checkEveryHours,
    ).toBe(3);
    expect(withChangeDetection(interval, "watch", 6).checkEveryHours).toBe(6);
    expect(withChangeDetection(blankLibrary(), "manual", 6).checkEveryHours).toBe(6);
    expect(
      withChangeDetection({ ...interval, checkEveryHours: 0 }, "interval", 6).checkEveryHours,
    ).toBe(1);
    // A server setting stored above a week, before the most was one, starts the form at a week.
    expect(withChangeDetection(blankLibrary(), "interval", 8760).checkEveryHours).toBe(168);
    const markup = renderToStaticMarkup(
      withServices(
        <CreateLibraryForm
          draft={{ ...blankLibrary(), changeDetection: "interval" }}
          nodes={[]}
          checkEveryHoursToStart={6}
          problem=""
          onDraftChange={ignore}
          onSubmit={ignore}
        />,
      ),
    );
    expect(markup).toMatch(/class="stepper__field"[^>]*value="6"/u);
  });

  it("says where its folders come from, and creates nothing until one is chosen", () => {
    const form = (paths: string[]): string =>
      renderToStaticMarkup(
        withServices(
          <CreateLibraryForm
            draft={{
              ...blankLibrary(),
              name: "movies",
              folders: paths.map((path) => ({ nodeName: "local", path })),
            }}
            nodes={[{ name: "local", isConnected: true, rootPaths: ["/media/films"], roots: [] }]}
            checkEveryHoursToStart={24}
            problem=""
            onDraftChange={ignore}
            onSubmit={ignore}
          />,
        ),
      );
    expect(form([])).toContain("<legend>Folders this library reads</legend>");
    expect(form([])).toContain("to add one, list it there and restart the node.");
    expect(form([])).toMatch(/<button type="submit" disabled="">Create and scan<\/button>/u);
    expect(form(["/media/films"])).toContain('<button type="submit">Create and scan</button>');
    expect(hasARoot(blankLibrary())).toBe(false);
  });

  // ui-audit-2026-11-04.md §3, Create a library: grouped, with Create and scan after the last field.
  it("groups the form as the library, its source and its scanning, with Create and scan after the last", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <CreateLibraryForm
          draft={{ ...blankLibrary(), changeDetection: "interval" }}
          nodes={[{ name: "local", isConnected: true, rootPaths: ["/media/films"], roots: [] }]}
          checkEveryHoursToStart={24}
          problem=""
          onDraftChange={ignore}
          onSubmit={ignore}
        />,
      ),
    );
    const groups = markup.split('<section class="create-library__group"').slice(1);
    expect(groups.map((group) => /<h2[^>]*>([^<]*)<\/h2>/u.exec(group)?.[1])).toEqual([
      "The library",
      "Its source",
      "Scanning",
    ]);
    const [what = "", source = "", scanning = ""] = groups;
    expect(what).toContain("<legend>What it holds</legend>");
    // Its folders are added from the file picker, over every machine; no machine is chosen apart.
    expect(source).toContain(">Add a folder…</button>");
    // Nor in a paragraph, whose content the picker's dialog, its heading and fieldset are not.
    expect(source).not.toMatch(/<p>(?:(?!<\/p>).)*Add a folder…/u);
    expect(source).not.toContain("<select");
    expect(source).toContain("<legend>Folders this library reads</legend>");
    expect(source).toContain("<legend>Where information comes from</legend>");
    expect(source).toContain("May the server write beside the media");
    expect(scanning).toContain("<legend>How changes are noticed</legend>");
    // The hours a Stepper from 1 to 168 (D538 §9), the scanning group's last field.
    expect(scanning).toMatch(/<span[^>]*class="stepper__label">Hours between checks<\/span>/u);
    expect(scanning).toContain('aria-label="Hours between checks, from 1 to 168"');
    // Nothing to fill in after the last group's fields but the button.
    expect(scanning.slice(scanning.lastIndexOf('<div class="stepper"'))).toMatch(
      /^<div class="stepper">(?:(?!<section).)*<\/div><\/section><button type="submit"[^>]*>Create and scan<\/button><\/form>$/u,
    );
  });

  it("keeps folders of every machine, one machine's path alone (file-picker.md §7, §8)", () => {
    const form = (nodeNames: readonly string[]): string =>
      renderToStaticMarkup(
        withServices(
          <CreateLibraryForm
            draft={{
              ...blankLibrary(),
              folders: [
                { nodeName: "nas", path: "/tank/media/films" },
                { nodeName: "attic", path: "/old" },
              ],
            }}
            nodes={nodeNames.map((name) => ({
              name,
              isConnected: name === "nas",
              rootPaths: [],
              roots: [],
            }))}
            checkEveryHoursToStart={24}
            problem=""
            onDraftChange={ignore}
            onSubmit={ignore}
          />,
        ),
      );
    // A machine not connected keeps its folders: nothing drops one machine's for another's.
    expect(form(["nas", "attic"])).toContain("<code>nas:/tank/media/films</code> <button");
    expect(form(["nas", "attic"])).toContain("<code>attic:/old</code>");
    expect(form(["nas"])).toContain("<code>/tank/media/films</code>");
  });

  it("adds no folder already chosen, nor one inside one chosen on its machine (file-picker.md §7)", () => {
    const chosen = [{ nodeName: "nas", path: "/tank/media" }];
    expect(chosenCovering(chosen, { nodeName: "nas", path: "/tank/media" })).toEqual(chosen[0]);
    expect(chosenCovering(chosen, { nodeName: "nas", path: "/tank/media/films" })).toEqual(
      chosen[0],
    );
    expect(
      chosenCovering(chosen, { nodeName: "attic", path: "/tank/media/films" }),
    ).toBeUndefined();
    expect(chosenCovering(chosen, { nodeName: "nas", path: "/tank/mediabox" })).toBeUndefined();
    // A folder above one chosen is added: the server leaves the one inside it out (D671 §1).
    expect(chosenCovering(chosen, { nodeName: "nas", path: "/tank" })).toBeUndefined();
  });

  it("says to start a node when none is connected, rather than offer nothing to choose", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <CreateLibraryForm
          draft={blankLibrary()}
          nodes={[{ name: "local", isConnected: false, rootPaths: [], roots: [] }]}
          checkEveryHoursToStart={24}
          problem=""
          onDraftChange={ignore}
          onSubmit={ignore}
        />,
      ),
    );
    expect(markup).toContain("No node has connected since the server started.");
  });

  it("offers other videos, asked no source, as they are never looked up online (D349)", () => {
    const other = {
      ...blankLibrary(),
      kind: "other" as const,
      folders: [{ nodeName: "local", path: "/media/home" }],
    };
    const markup = renderToStaticMarkup(
      withServices(
        <CreateLibraryForm
          draft={other}
          nodes={[{ name: "local", isConnected: true, rootPaths: ["/media/home"], roots: [] }]}
          checkEveryHoursToStart={24}
          problem=""
          onDraftChange={ignore}
          onSubmit={ignore}
        />,
      ),
    );
    expect(markup).toContain("Other videos: home movies, concerts, lectures, clips");
    expect(markup).not.toContain("<legend>Where information comes from</legend>");
    expect(markup).toContain("Other videos are never looked up online");
    expect(libraryToCreate(other)).not.toHaveProperty("metadataSource");
    expect(libraryToCreate(blankLibrary()).metadataSource).toBe("nfoThenTmdb");
  });

  it("starts a new library watched for changes, as a folder that cannot be watched says why", () => {
    expect(blankLibrary().changeDetection).toBe("watch");
  });
});
