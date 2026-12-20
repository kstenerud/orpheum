// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

// A read of the details of the session this tab hosts tells the session store who is invited (the
// company's invited, session-company.ts), as the page's own read and as the bar's prefetch.

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, expect, it } from "vitest";

import { useHostedDetailsRead, usePrefetchedHostedDetails } from "./hosted-details.ts";
import { readLinks, type LinkWord } from "./session-company.ts";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

const links: readonly LinkWord[] = [
  { id: 4, hostNote: "Mum", joinOrder: 1 },
  { id: 5, hostNote: "Dad", joinOrder: 2, usedByMemberId: 2 },
];
const details = {
  sessionId: 12,
  links,
  members: [{ id: 1, name: "Host", isHost: true, devices: [] }],
};

let mounted: Mounted | undefined;
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  window.sessionStorage.clear();
});

function ReadsTheDetails(): JSX.Element {
  useHostedDetailsRead(12);
  return <p>{"the session's page"}</p>;
}

function PrefetchesTheDetails(): JSX.Element {
  usePrefetchedHostedDetails();
  return <p>{"any page"}</p>;
}

it("notes every link the details say, used or not, as the session's page reads them", async () => {
  mounted = await mount(
    withServices(<ReadsTheDetails />, servedBy({ "GET /together/12": [200, details] })),
  );
  await settleUntil(() => readLinks(12) !== undefined);
  expect(readLinks(12)).toEqual(links);
});

it("notes every link the details say as the bar has them at hand for the session this tab hosts", async () => {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 12, credential: "host-credential" }),
  );
  mounted = await mount(
    withServices(<PrefetchesTheDetails />, servedBy({ "GET /together/12": [200, details] })),
  );
  await settleUntil(() => readLinks(12) !== undefined);
  expect(readLinks(12)).toEqual(links);
});
