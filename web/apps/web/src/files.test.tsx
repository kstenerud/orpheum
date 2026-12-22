// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { groupByReason, Files, ReasonGroups } from "./files.tsx";
import { buttonWithText, click, mount, servedBy, type Heard } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import type { SeenFile } from "./library-files-pages.ts";

const file = (
  id: number,
  filing: string,
  why: { reason?: string; detail?: NonNullable<SeenFile["errorDetail"]> } = {},
): SeenFile => ({
  id,
  libraryId: 1,
  path: `/media/${String(id)}.mkv`,
  filing,
  firstSeenAtMs: 1,
  lastSeenAtMs: 1,
  ...(why.reason === undefined ? {} : { filingReason: why.reason }),
  ...(why.detail === undefined ? {} : { errorDetail: why.detail }),
});

describe("what the scanner saw", () => {
  it("groups files by filing and reason, the largest group first", () => {
    const groups = groupByReason([
      file(1, "errored", { reason: "permissionDenied" }),
      file(2, "skipped", { reason: "extension" }),
      file(3, "errored", { reason: "permissionDenied" }),
      file(4, "listed"),
    ]);
    expect(groups.map((group) => [group.filing, group.filingReason, group.files.length])).toEqual([
      ["errored", "permissionDenied", 2],
      ["skipped", "extension", 1],
      ["listed", "", 1],
    ]);
  });

  it("names each group and opens to its paths and the platform's words", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <ReasonGroups
          files={[
            file(1, "errored", {
              reason: "permissionDenied",
              detail: {
                text: "permission denied",
                ownerUid: 1000,
                groupGid: 100,
                modeText: "-rw-------",
                occurrenceCount: 1,
              },
            }),
          ]}
        />,
      ),
    );
    expect(markup).toContain("<summary>Could not be read · permissionDenied (1)</summary>");
    expect(markup).toContain("<code>/media/1.mkv</code>");
    expect(markup).toContain("Details: permission denied (owner 1000, group 100, mode -rw-------)");
  });
});

describe("the files screen", () => {
  it("asks for one library's files by library, the one name of the filter (D416 §6)", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "GET /files": [200, { files: [file(1, "listed")] }] }, heard);
    const mounted = await mount(withServices(<Files libraryId={3} />, services));
    const asked = new URLSearchParams(heard[0]?.query);
    expect(heard[0]?.methodAndPath).toBe("GET /files");
    expect(asked.get("library")).toBe("3");
    expect(asked.has("libraryId")).toBe(false);
    expect(mounted.container.textContent).toContain("/media/1.mkv");
    mounted.unmount();
  });

  // The owner, 2026-10-28: the choosers a page's view is chosen by are one drop-down.
  it("shows one filing chosen in its Show chooser, the app's drop-down", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "GET /files": [200, { files: [] }] }, heard);
    const mounted = await mount(withServices(<Files libraryId={3} />, services));
    const chooser = mounted.container.querySelector(".route-chooser__button");
    expect(chooser?.textContent).toBe("Everything");
    await click(chooser);
    await click(buttonWithText(mounted.container, "Could not be read"));
    expect(new URLSearchParams(heard.at(-1)?.query).get("filing")).toBe("errored");
    expect(mounted.container.querySelector(".route-chooser__button")?.textContent).toBe(
      "Could not be read",
    );
    mounted.unmount();
  });
});
