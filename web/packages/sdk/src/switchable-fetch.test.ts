// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { SwitchableFetch } from "./switchable-fetch.ts";

describe("the switchable fetch", () => {
  it("sends on the path in use, and on a new one once it is switched", async () => {
    const paths: string[] = [];
    const via = (name: string) => (request: Request) => {
      paths.push(`${name} ${new URL(request.url).pathname}`);
      return Promise.resolve(new Response(null, { status: 204 }));
    };
    const routed = new SwitchableFetch(via("https"));
    await routed.fetch(new Request("https://app.example/a"));
    routed.use(via("webrtc"), "webrtc");
    await routed.fetch(new Request("https://app.example/b"));
    expect(paths).toEqual(["https /a", "webrtc /b"]);
  });
});
