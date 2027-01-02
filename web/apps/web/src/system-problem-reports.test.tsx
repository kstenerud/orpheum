// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { SystemProblemReports } from "./system-problem-reports.tsx";
import {
  bodyField,
  buttonWithText,
  click,
  mount,
  servedBy,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const report = {
  id: 4,
  userName: "dan",
  madeAtMs: 1_790_000_000_000,
  version: "0.9.0",
  words: "the sound drifts",
};

/** The Problem reports section, its server answering answers. */
async function section(answers: Answers, heard: Heard[] = []): Promise<HTMLElement> {
  mounted = await mount(withServices(<SystemProblemReports />, servedBy(answers, heard)));
  return mounted.container;
}

/** The downloads the section asked for, by their query. */
function downloads(heard: readonly Heard[]): (string | undefined)[] {
  return heard
    .filter((each) => each.methodAndPath === "GET /problem-reports/4")
    .map((each) => each.query);
}

describe("Diagnostics' Problem reports (D524 §2, §4)", () => {
  it("says there is none when no one has reported", async () => {
    const container = await section({ "GET /problem-reports": [200, { reports: [] }] });
    expect(container.textContent).toContain("No one has reported a problem.");
  });

  it("lists each report with who, when, which version and their words, and one gone as gone", async () => {
    const gone = { ...report, id: 5, userName: undefined, words: "it stopped" };
    const container = await section({
      "GET /problem-reports": [200, { reports: [report, gone] }],
    });
    const summaries = [...container.querySelectorAll("summary")].map((each) => each.textContent);
    expect(summaries[0]).toMatch(/^dan, .+, version 0\.9\.0$/u);
    expect(summaries[1]).toMatch(/^Someone whose account is gone, /u);
    expect(container.querySelector("blockquote")?.textContent).toBe("the sound drifts");
  });

  it("lists every page of the reports, following each page's cursor to the last (D891 §3)", async () => {
    const heard: Heard[] = [];
    const older = { ...report, id: 3, words: "it stopped" };
    const container = await section(
      {
        "GET /problem-reports": [
          [200, { reports: [report], nextCursor: "p2" }],
          [200, { reports: [older] }],
        ],
      },
      heard,
    );
    expect([...container.querySelectorAll("blockquote")].map((each) => each.textContent)).toEqual([
      "the sound drifts",
      "it stopped",
    ]);
    expect(heard.map((each) => `${each.methodAndPath}${each.query ?? ""}`)).toEqual([
      "GET /problem-reports?limit=500",
      "GET /problem-reports?limit=500&cursor=p2",
    ]);
  });

  it("downloads the form chosen, the other library's names only in the full one when asked", async () => {
    const heard: Heard[] = [];
    const container = await section(
      {
        "GET /problem-reports": [200, { reports: [report] }],
        "GET /problem-reports/4": [200, { whole: "# Report\n", summary: "the summary" }],
      },
      heard,
    );
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    await click(checkbox);
    await click(buttonWithText(container, "Shareable"));
    expect(container.textContent).toContain("every name it found is hidden");
    expect(container.querySelector("textarea")?.value).toBe("the summary");
    expect(buttonWithText(container, "Save problem-report-4-shareable.md")).toBeDefined();
    await click(buttonWithText(container, "Full"));
    expect(container.textContent).toContain("Do not share it.");
    await click(checkbox);
    await click(buttonWithText(container, "Full"));
    expect(downloads(heard)).toEqual([
      "?form=shareable",
      "?form=full&includeOther=true",
      "?form=full",
    ]);
  });

  it("sends a report to the developer as it is shown, at the confirmed press (D920)", async () => {
    const heard: Heard[] = [];
    const sent = { markdown: "# Report\n", digest: "ab12", sendsTo: "https://api.orpheum.dev" };
    const container = await section(
      {
        "GET /problem-reports": [200, { reports: [report] }],
        "GET /problem-reports/4/sent": [200, sent],
        "POST /problem-reports/4/send": [200, { id: "r-9" }],
      },
      heard,
    );
    await click(buttonWithText(container, "Send to the developer"));
    await click(buttonWithText(container, "Send"));
    await click(buttonWithText(container, "Send it"));
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /problem-reports/4/send");
    expect(container.textContent).toContain("Sent. The developer has it as report r-9.");
  });

  it("deletes a report only at the confirmed press, then lists the reports again", async () => {
    const heard: Heard[] = [];
    const container = await section(
      {
        "GET /problem-reports": [
          [200, { reports: [report] }],
          [200, { reports: [] }],
        ],
        "DELETE /problem-reports/4": [204, undefined],
      },
      heard,
    );
    await click(buttonWithText(container, "Delete"));
    expect(heard.filter((each) => each.methodAndPath.startsWith("DELETE"))).toEqual([]);
    await click(buttonWithText(container, "Delete the report"));
    expect(heard.filter((each) => each.methodAndPath.startsWith("DELETE"))).toHaveLength(1);
    expect(container.textContent).toContain("No one has reported a problem.");
  });

  it("applies a report's suggested sound offset to everyone at the confirmed press, by the file's everyone's call (D537 §2, §5)", async () => {
    const heard: Heard[] = [];
    const suggesting = { ...report, soundOffset: { fileId: 31, soundOffsetMs: -120 } };
    const container = await section(
      {
        "GET /problem-reports": [200, { reports: [suggesting, { ...report, id: 5 }] }],
        "PUT /files/31/sound-offset": [204, undefined],
      },
      heard,
    );
    const said = container.querySelectorAll(".system-problem-reports__sound-offset");
    expect(said).toHaveLength(1);
    expect(said[0]?.textContent).toContain(
      "Suggests file 31's sound plays 120 ms earlier, for everyone.",
    );
    const puts = (): Heard[] => heard.filter((each) => each.methodAndPath.startsWith("PUT"));
    await click(buttonWithText(container, "Apply to everyone"));
    expect(puts()).toEqual([]);
    expect(container.textContent).toContain("Apply this sound timing to everyone?");
    await click(buttonWithText(container, "Apply it"));
    expect(puts().map((each) => each.methodAndPath)).toEqual(["PUT /files/31/sound-offset"]);
    expect(bodyField(puts()[0]!, "soundOffsetMs")).toBe(-120);
    expect(container.textContent).toContain("Applied: everyone hears the file this way");
  });
});
