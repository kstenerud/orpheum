// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * Browse's bar (file-picker.md §12): its path field opens a typed folder, ‹ goes up one, and its
 * search finds a library's folder by name, below the folder shown.
 */

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { LibraryFolders } from "./library-folders.tsx";
import type { Route } from "./router.ts";
import {
  click,
  enter,
  fire,
  keyEvent,
  mount,
  servedBy,
  settleUntil,
  type Answer,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** The library's folders: the top holds 2024, which holds Summer, which holds Beach. */
const folders: Readonly<Record<string, readonly string[]>> = {
  "": ["2024"],
  "2024": ["2024/Summer"],
  "2024/Summer": ["2024/Summer/Beach"],
  "2024/Summer/Beach": [],
};

/** The server's answer to a folder's request: its subfolders, no videos. */
function folderAnswer(query: URLSearchParams): Answer {
  const folder = query.get("folder") ?? "";
  return [
    200,
    {
      folder,
      subfolders: (folders[folder] ?? []).map((path) => ({
        name: path.split("/").at(-1),
        path,
        videoCount: 1,
      })),
      titles: [],
      videos: [],
    },
  ];
}

/** A folder's route, as the test's Browse names it. */
function folderRoute(folder: string | undefined): Route {
  return {
    screen: "browse",
    library: 5,
    view: "folders",
    ...(folder === undefined ? {} : { folder }),
  };
}

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** Browse of library 5 at 2024, its services given to check where it went. */
async function mountAt2024(): Promise<{ readonly mounted: Mounted; readonly route: () => Route }> {
  const services = servedBy({ "GET /libraries/5/folders": folderAnswer });
  const shown = await mount(
    withServices(
      <LibraryFolders
        libraryId={5}
        folder="2024"
        choice={{ sort: "name", order: "ascending" }}
        upward={{
          crumbs: [{ label: "Home movies", to: folderRoute(undefined), isIt: () => false }],
          here: "2024",
        }}
        folderRoute={folderRoute}
      />,
      services,
    ),
  );
  await settleUntil(() => shown.container.querySelector(".file-picker__row") !== null);
  return { mounted: shown, route: () => services.navigation.route() };
}

describe("Browse's bar (file-picker.md §12)", () => {
  it("shows the folder's path from the library's top, and opens a typed one at Enter", async () => {
    const at = await mountAt2024();
    mounted = at.mounted;
    const path = mounted.container.querySelector<HTMLInputElement>(".file-picker__path");
    expect(path?.value).toBe("/2024");
    await enter(path, "/2024/./Summer/");
    await fire(path, keyEvent("keydown", { key: "Enter", bubbles: true }));
    expect(at.route()).toMatchObject({ folder: "2024/Summer" });
  });

  it("goes up one folder by ‹", async () => {
    const at = await mountAt2024();
    mounted = at.mounted;
    await click(mounted.container.querySelector('.file-picker__up [role="button"]'));
    expect(at.route()).toMatchObject({ screen: "browse", library: 5 });
    expect(at.route()).not.toHaveProperty("folder");
  });

  it("finds a folder below the one shown by its name, and opens it", async () => {
    const at = await mountAt2024();
    mounted = at.mounted;
    await click(mounted.container.querySelector('.file-picker__search-toggle [role="button"]'));
    await enter(mounted.container.querySelector(".file-picker__search"), "beach");
    await settleUntil(() => mounted?.container.querySelector(".file-picker__row--found") !== null);
    const found = mounted.container.querySelector(".file-picker__row--found");
    expect(found?.getAttribute("aria-label")).toBe("/2024/Summer/Beach");
    await click(found);
    expect(at.route()).toMatchObject({ folder: "2024/Summer/Beach" });
  });
});
