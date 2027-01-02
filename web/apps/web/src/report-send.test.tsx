// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, expect, it } from "vitest";

import { SendReportButton } from "./report-send.tsx";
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

const name = "filed-wrongly-606-20261016T210000Z.md";
const sent = {
  markdown: "# Filed wrongly: Brass Arena\n\nuser: [person-1]\n",
  digest: "9f2c",
  sendsTo: "https://api.orpheum-app.com",
};

/** The filing report's Send to the developer, served by answers. */
async function mountFiling(answers: Answers, heard: Heard[]): Promise<Mounted> {
  return await mount(
    withServices(<SendReportButton report={{ kind: "filing", name }} />, servedBy(answers, heard)),
  );
}

/** Opens the dialog, presses Send and confirms. */
async function sendIt(container: HTMLElement): Promise<void> {
  await click(buttonWithText(container, "Send to the developer"));
  await click(buttonWithText(container, "Send"));
  await click(buttonWithText(container, "Send it"));
}

it("shows a filing report exactly as it will be sent, and sends it only once confirmed (D920)", async () => {
  const heard: Heard[] = [];
  mounted = await mountFiling(
    {
      [`GET /filing-reports/${name}/sent`]: [200, sent],
      [`POST /filing-reports/${name}/send`]: [200, { id: "r-7" }],
    },
    heard,
  );
  await click(buttonWithText(mounted.container, "Send to the developer"));
  expect(mounted.container.querySelector("textarea")?.value).toBe(sent.markdown);
  expect(mounted.container.querySelector("textarea")?.readOnly).toBe(true);
  expect(mounted.container.textContent).toContain(
    "This is exactly what will be sent to https://api.orpheum-app.com.",
  );
  await click(buttonWithText(mounted.container, "Send"));
  expect(heard.map((each) => each.methodAndPath)).toEqual([`GET /filing-reports/${name}/sent`]);
  await click(buttonWithText(mounted.container, "Send it"));
  const posted = heard.find((each) => each.methodAndPath === `POST /filing-reports/${name}/send`);
  expect(posted === undefined ? undefined : bodyField(posted, "digest")).toBe("9f2c");
  expect(mounted.container.textContent).toContain("Sent. The developer has it as report r-7.");
  expect(buttonWithText(mounted.container, "Send")).toBeUndefined();
});

it("sends a problem report by its id, the cast remote's among them (D920)", async () => {
  const heard: Heard[] = [];
  mounted = await mount(
    withServices(
      <SendReportButton report={{ kind: "problem", id: 12 }} />,
      servedBy(
        {
          "GET /problem-reports/12/sent": [200, sent],
          "POST /problem-reports/12/send": [200, { id: "r-8" }],
        },
        heard,
      ),
    ),
  );
  await sendIt(mounted.container);
  expect(heard.map((each) => each.methodAndPath)).toEqual([
    "GET /problem-reports/12/sent",
    "POST /problem-reports/12/send",
  ]);
  expect(mounted.container.textContent).toContain("Sent. The developer has it as report r-8.");
});

it("says the report changed when what would be sent is no longer what was shown", async () => {
  mounted = await mountFiling(
    {
      [`GET /filing-reports/${name}/sent`]: [200, sent],
      [`POST /filing-reports/${name}/send`]: [
        409,
        { error: { code: "stale", message: "changed" } },
      ],
    },
    [],
  );
  await sendIt(mounted.container);
  expect(mounted.container.textContent).toContain(
    "The report changed since it was shown. Close this and open it again to see what will be sent.",
  );
});

it("says a report too large for the project is too large", async () => {
  mounted = await mountFiling(
    {
      [`GET /filing-reports/${name}/sent`]: [200, sent],
      [`POST /filing-reports/${name}/send`]: [
        502,
        { error: { code: "providerError", message: "too large", detail: { reason: "tooLarge" } } },
      ],
    },
    [],
  );
  await sendIt(mounted.container);
  expect(mounted.container.textContent).toContain(
    "It is too large for the outside service to take.",
  );
});
