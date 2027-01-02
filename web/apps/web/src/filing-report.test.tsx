// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { FilingReportButton, FilingReportsToFix } from "./filing-report.tsx";
import { useFilingReports } from "./filing-reports.ts";
import { buttonWithText, click, mount, servedBy, type Heard, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { IsAdminContext } from "./is-admin.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const report = {
  name: "filed-wrongly-606-20261016T210000Z.md",
  path: "/var/lib/orpheum/core/backups/reports/filed-wrongly-606-20261016T210000Z.md",
  markdown: "# Filed wrongly: Greywolf\n",
};

it("writes an admin's report on the server and shows it, with where it is, to copy (D306 §3)", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <IsAdminContext value={true}>
        <FilingReportButton itemId={606} />
      </IsAdminContext>,
      servedBy({ "POST /items/606/filing-report": [201, report] }, heard),
    ),
  );
  await click(buttonWithText(mounted.container, "Report this"));
  expect(heard.map((each) => each.methodAndPath)).toEqual(["POST /items/606/filing-report"]);
  expect(mounted.container.querySelector("textarea")?.value).toBe("# Filed wrongly: Greywolf\n");
  expect(mounted.container.textContent).toContain(`Saved on the server as ${report.path}.`);
  expect(buttonWithText(mounted.container, "Copy")).not.toBeNull();
  // Beside Copy, the report's sending to the developer (D920).
  expect(buttonWithText(mounted.container, "Send to the developer")).toBeDefined();
});

it("offers no report to someone who is not an admin", async () => {
  mounted = await mount(withServices(<FilingReportButton itemId={606} />, servedBy({})));
  expect(mounted.container.textContent).toBe("");
});

// Libraries' To fix row of them (D832 §6).
function Reports(): JSX.Element {
  const [reports, readAgain] = useFilingReports();
  return (
    <ul>
      <FilingReportsToFix reports={reports} onDeleted={readAgain} />
    </ul>
  );
}

it("lists Libraries' reports in a fold, and reads one when it is opened", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <Reports />,
      servedBy(
        {
          "GET /filing-reports": [
            200,
            { reports: [{ name: report.name, sizeBytes: 30, writtenAtMs: 1_792_190_000_000 }] },
          ],
          [`GET /filing-reports/${report.name}`]: [
            200,
            { name: report.name, markdown: report.markdown },
          ],
        },
        heard,
      ),
    ),
  );
  expect(mounted.container.textContent).toContain(report.name);
  const details = mounted.container.querySelectorAll("details")[1];
  await act(async () => {
    if (details !== undefined) {
      details.open = true;
      details.dispatchEvent(new Event("toggle"));
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(heard.map((each) => each.methodAndPath)).toContain(`GET /filing-reports/${report.name}`);
  expect(mounted.container.querySelector("textarea")?.value).toBe(report.markdown);
});

it("says where a report too large to show is, on the core's filesystem (D919)", async () => {
  mounted = await mount(
    withServices(
      <Reports />,
      servedBy({
        "GET /filing-reports": [
          200,
          {
            reports: [
              {
                name: report.name,
                path: report.path,
                sizeBytes: 5_000_000,
                writtenAtMs: 1_792_190_000_000,
              },
            ],
          },
        ],
        [`GET /filing-reports/${report.name}`]: [
          422,
          { error: { code: "unreadable", message: "too large" } },
        ],
      }),
    ),
  );
  const details = mounted.container.querySelectorAll("details")[1];
  await act(async () => {
    if (details !== undefined) {
      details.open = true;
      details.dispatchEvent(new Event("toggle"));
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(mounted.container.textContent).toContain(
    `The report is too large to show. It's on the core's filesystem at ${report.path}`,
  );
});

it("deletes a report once the admin confirms, and its row goes with the last (D832 §6)", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <Reports />,
      servedBy(
        {
          "GET /filing-reports": [
            [
              200,
              { reports: [{ name: report.name, sizeBytes: 30, writtenAtMs: 1_792_190_000_000 }] },
            ],
            [200, { reports: [] }],
          ],
          [`DELETE /filing-reports/${report.name}`]: [204, undefined],
        },
        heard,
      ),
    ),
  );
  expect(mounted.container.textContent).toContain("Reports of what was filed wrongly: 1");
  await click(buttonWithText(mounted.container, "Delete"));
  await click(buttonWithText(mounted.container, "Delete the report"));
  expect(heard.map((each) => each.methodAndPath)).toContain(
    `DELETE /filing-reports/${report.name}`,
  );
  expect(mounted.container.textContent).toBe("");
});
