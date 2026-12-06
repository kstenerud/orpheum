// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import {
  ownMediaLoadsSender,
  sendOwnMediaLoadsBy,
  signMediaLoad,
  viewerHeaderName,
} from "./media-credentials.ts";

describe("a media load's credentials", () => {
  it("sign it with the session's token and a viewer's membership, unless it names its own", () => {
    const bare = new Headers();
    signMediaLoad(bare, { token: "t1", viewer: "v1" });
    expect([bare.get("Authorization"), bare.get(viewerHeaderName)]).toEqual(["Bearer t1", "v1"]);
    const own = new Headers([["Authorization", "Bearer own"]]);
    signMediaLoad(own, { token: "t1", viewer: undefined });
    expect([own.get("Authorization"), own.get(viewerHeaderName)]).toEqual(["Bearer own", null]);
  });
});

describe("the page's own media loads (D627)", () => {
  it("go by the path the page names, signed with its credentials at the time of each", async () => {
    let token = "t1";
    const sent: string[] = [];
    sendOwnMediaLoadsBy(
      (request) => {
        sent.push(`${request.url} as ${String(request.headers.get("Authorization"))}`);
        return Promise.resolve(new Response("bytes"));
      },
      () => ({ token, viewer: undefined }),
    );
    const send = ownMediaLoadsSender();
    await send?.(new Request("https://app.example/api/v1/chunks/x"));
    token = "t2";
    await send?.(new Request("https://app.example/api/v1/chunks/y"));
    expect(sent).toEqual([
      "https://app.example/api/v1/chunks/x as Bearer t1",
      "https://app.example/api/v1/chunks/y as Bearer t2",
    ]);
  });

  it("go by the path the page names as each is sent, not as its sender was taken", async () => {
    const sent: string[] = [];
    const pathNamed = (name: string) => (request: Request) => {
      sent.push(`${name}: ${request.url}`);
      return Promise.resolve(new Response("bytes"));
    };
    const noCredentials = () => ({ token: undefined, viewer: undefined });
    sendOwnMediaLoadsBy(pathNamed("webrtc"), noCredentials);
    const send = ownMediaLoadsSender(); // a playback takes it as it starts
    await send?.(new Request("https://app.example/api/v1/chunks/x"));
    sendOwnMediaLoadsBy(pathNamed("https"), noCredentials); // the page's path moved
    await send?.(new Request("https://app.example/api/v1/chunks/y"));
    expect(sent).toEqual([
      "webrtc: https://app.example/api/v1/chunks/x",
      "https: https://app.example/api/v1/chunks/y",
    ]);
  });
});
