// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { LiveProvider } from "./live.tsx";
import { useReadAgainAsCastEnds } from "./read-again-as-cast-ends.ts";
import { sending } from "./test-castee.tsx";
import { mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";

describe("a page read again as a cast ends (D740 §5)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("reads its film again once, as the cast this device sends ends, so Play says where it stood", async () => {
    let reads = 0;
    function Page(): null {
      useReadAgainAsCastEnds(() => {
        reads += 1;
      });
      return null;
    }
    const server = fakeTogetherServer();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Page />
        </LiveProvider>,
        {
          ...servedBy({ "GET /me/devices": [200, { devices: [] }] }, [], "token"),
          openTogetherSocket: server.openSocket,
        },
      ),
    );
    await server.accept();
    await server.say({ type: "sending" });
    expect(reads).toBe(0);
    await server.say({ type: "sending", sending });
    expect(reads).toBe(0);
    await server.say({ type: "sending" });
    await settleUntil(() => reads === 1);
    expect(reads).toBe(1);
  });
});
