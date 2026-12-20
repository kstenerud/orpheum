// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { apiPrefix } from "@orpheum/sdk/client";
import { afterEach, describe, expect, it } from "vitest";

import { storageThatNeverThrows, tabStorage, type StringStorage } from "./browser-storage.ts";
import { castMembershipsHeaderName, endCast, listMyCasts, startCast } from "./cast.ts";
import { testServices } from "./test-services.tsx";
import {
  forgetCastMemberships,
  keepCastMembership,
  readCastMemberships,
} from "./together-storage.ts";

function memoryStorage(): StringStorage {
  const items = new Map<string, string>();
  return storageThatNeverThrows({
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
    removeItem: (key) => {
      items.delete(key);
    },
  });
}

/** A request as the test's server heard it: its method and path, and the memberships header. */
interface HeardWithHeader {
  readonly methodAndPath: string;
  readonly memberships: string | null;
}

/** An api whose server answers by method and path, hearing each request's memberships header. */
function apiAnswering(
  answers: Readonly<Record<string, unknown>>,
  heard: HeardWithHeader[],
): ReturnType<typeof testServices>["api"] {
  return testServices("token", "/browse?library=1", (request) => {
    const methodAndPath = `${request.method} ${new URL(request.url).pathname.slice(apiPrefix.length)}`;
    heard.push({ methodAndPath, memberships: request.headers.get(castMembershipsHeaderName) });
    const body = answers[methodAndPath];
    if (body === undefined) {
      return Promise.reject(new Error(`the test has no answer for ${methodAndPath}`));
    }
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: methodAndPath === "POST /me/casts" ? 201 : 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
  }).api;
}

/** A cast as the server answers it to its sender. */
function castAnswered(castId: number, sessionId: number, credential: string): unknown {
  return { castId, isSender: true, membershipCredential: credential, sessionId };
}

describe("the cast memberships a tab keeps (the owner, 2026-12-03)", () => {
  it("keeps each cast's session and credential, and forgets the ones named, or every one", () => {
    const storage = memoryStorage();
    keepCastMembership(storage, 3, { sessionId: 30, credential: "three" });
    keepCastMembership(storage, 4, { sessionId: 40, credential: "four" });
    expect(readCastMemberships(storage)).toEqual(
      new Map([
        [3, { sessionId: 30, credential: "three" }],
        [4, { sessionId: 40, credential: "four" }],
      ]),
    );
    forgetCastMemberships(storage, [3]);
    expect([...readCastMemberships(storage).keys()]).toEqual([4]);
    forgetCastMemberships(storage);
    expect(readCastMemberships(storage).size).toBe(0);
  });

  it("reads what it did not write as keeping none", () => {
    const storage = memoryStorage();
    storage.setItem("orpheum.together.casts", "not json");
    expect(readCastMemberships(storage).size).toBe(0);
    storage.setItem(
      "orpheum.together.casts",
      JSON.stringify({ x: { sessionId: 1, credential: "c" }, 5: { sessionId: 1 } }),
    );
    expect(readCastMemberships(storage).size).toBe(0);
  });
});

describe("a cast's page and the credential it keeps (the owner, 2026-12-03)", () => {
  afterEach(() => {
    window.sessionStorage.clear();
  });

  it("keeps the credential a cast it starts is answered with", async () => {
    const api = apiAnswering({ "POST /me/casts": castAnswered(9, 90, "sender") }, []);
    await startCast(api, 2, undefined);
    expect(readCastMemberships(tabStorage()).get(9)).toEqual({
      sessionId: 90,
      credential: "sender",
    });
  });

  it("sends the credentials it keeps as it lists its casts, in a header, and keeps what it is answered", async () => {
    keepCastMembership(tabStorage(), 9, { sessionId: 90, credential: "kept" });
    const heard: HeardWithHeader[] = [];
    const api = apiAnswering(
      { "GET /me/casts": { casts: [castAnswered(9, 91, "handed")] } },
      heard,
    );
    await listMyCasts(api);
    expect(heard).toEqual([{ methodAndPath: "GET /me/casts", memberships: "9:90:kept" }]);
    expect(readCastMemberships(tabStorage()).get(9)).toEqual({
      sessionId: 91,
      credential: "handed",
    });
  });

  it("sends no header while it keeps none", async () => {
    const heard: HeardWithHeader[] = [];
    const api = apiAnswering({ "GET /me/casts": { casts: [] } }, heard);
    await listMyCasts(api);
    expect(heard).toEqual([{ methodAndPath: "GET /me/casts", memberships: null }]);
  });

  it("forgets the credential of a cast no longer listed, which has ended", async () => {
    keepCastMembership(tabStorage(), 9, { sessionId: 90, credential: "kept" });
    keepCastMembership(tabStorage(), 8, { sessionId: 80, credential: "other" });
    const api = apiAnswering({ "GET /me/casts": { casts: [castAnswered(8, 80, "other")] } }, []);
    await listMyCasts(api);
    expect([...readCastMemberships(tabStorage()).keys()]).toEqual([8]);
  });

  it("forgets the credential of a cast it ends", async () => {
    keepCastMembership(tabStorage(), 9, { sessionId: 90, credential: "kept" });
    const api = apiAnswering({ "POST /me/casts/9/end": { positionMs: 0, isPlaying: false } }, []);
    await endCast(api, 9, "stopped");
    expect(readCastMemberships(tabStorage()).size).toBe(0);
  });
});
