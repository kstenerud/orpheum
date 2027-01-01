// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/** "Identified incorrectly" shows the file's name and its folder's, which may hold clues (the owner, 2026-10-20). */

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { IsAdminContext } from "./is-admin.ts";
import { fileNamesOf } from "./match-correction.tsx";
import { buttonNamed, buttonWithText, click, mount, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { TitleView, type TitleDetail } from "./title.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const film: TitleDetail = {
  id: 10,
  kind: "film",
  name: "Metropolis",
  year: 1927,
  identificationState: "identified",
  art: {},
  versions: [
    {
      id: 1,
      files: [{ id: 1, path: "/library/Metropolis (1927)/Metropolis.mkv", streams: [] }],
    },
  ],
  extras: [],
};

async function dialogOf(title: TitleDetail): Promise<Element | null> {
  mounted = await mount(
    withServices(
      <IsAdminContext value={true}>
        <TitleView title={title} onMatchCorrected={() => undefined} />
      </IsAdminContext>,
    ),
  );
  await click(buttonNamed(mounted.container, "More actions"));
  await click(buttonWithText(mounted.container, "Identified incorrectly"));
  return mounted.container.querySelector("dialog");
}

describe("the Identified incorrectly dialog", () => {
  it("shows the file's name and its folder's name, never the path to them", async () => {
    const dialog = await dialogOf(film);
    const shown = dialog?.querySelector(".identified-files")?.textContent;
    expect(shown).toBe("File: Metropolis.mkvFolder: Metropolis (1927)");
    expect(dialog?.textContent).not.toContain("/library");
  });

  it("shows no names where the server sent no path", async () => {
    const dialog = await dialogOf({
      ...film,
      versions: [{ id: 1, files: [{ id: 1, streams: [] }] }],
    });
    expect(dialog?.querySelector(".identified-files")).toBeNull();
  });
});

describe("fileNamesOf", () => {
  it("keeps the last two parts of a path of either separator", () => {
    expect(fileNamesOf([{ files: [{ path: "C:\\m\\a\\b.mkv" }, { path: "b.mkv" }, {}] }])).toEqual([
      { name: "b.mkv", folder: "a" },
      { name: "b.mkv", folder: undefined },
    ]);
  });
});
