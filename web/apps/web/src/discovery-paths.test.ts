// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it, vi } from "vitest";

import type { Target } from "@orpheum/sdk/core-target";
import { heldRelayCredentials, holdRelayCredentials } from "@orpheum/sdk/together-voice-relay";
import { reachCore, webrtcAfterMs, type Reached, type Reaching } from "./discovery-start.ts";

const fingerprint = "Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw";

describe("the paths a core is reached by after the first (webrtc-transport.md W2c item 6)", () => {
  const lan = "https://192-168-1-2.k7xq2.zone.example:8443";
  const ipv6 = "https://2a00-1.k7xq2.zone.example";
  const target: Target = {
    coreId: "k7xq2",
    fingerprint,
    held: { bootstrapToken: "a-bootstrap-token" },
    key: new Uint8Array(32),
    iceServers: [],
    directUrls: [lan, ipv6],
    lanUrls: [lan],
  };

  it("takes another name when the one in use fails, and the LAN again once it answers", async () => {
    let isLanBlocked = true;
    const fetched: typeof fetch = (url) => {
      const address = url instanceof Request ? url.url : url.toString();
      return address.startsWith(lan) && isLanBlocked
        ? Promise.reject(new TypeError("NetworkError when attempting to fetch resource."))
        : Promise.resolve(new Response("{}", { status: 200 }));
    };
    const reaching = await reachCore(
      { clientApi: "https://discovery.example/client/v1", fetch: fetched },
      target,
    );
    expect(reaching.first).toEqual({ kind: "direct", origin: ipv6 });
    expect(await reaching.better(reaching.first)).toBeUndefined();
    isLanBlocked = false;
    const better = await reaching.better(reaching.first);
    expect(better).toEqual({ kind: "direct", origin: lan });
    expect(await reaching.better({ kind: "direct", origin: lan })).toBeUndefined();
    expect(await reaching.another({ kind: "direct", origin: lan })).toEqual({
      kind: "direct",
      origin: ipv6,
    });
  });

  it("holds the relay credentials the discovery gave for the core, for the page's voice calls (D727 §1)", async () => {
    const hostedRelay = { urls: ["turn:relay.test:3478"], username: "h", credential: "c" };
    holdRelayCredentials(undefined);
    await reachCore(
      {
        clientApi: "https://discovery.example/client/v1",
        fetch: () => Promise.resolve(new Response("{}", { status: 200 })),
      },
      { ...target, iceServers: [hostedRelay] },
    );
    expect(heldRelayCredentials()?.config).toEqual({ iceServers: [hostedRelay] });
    holdRelayCredentials(undefined);
  });

  it("never tries a LAN name the browser was told to refuse, and leaves it out of the look while it asks (W2c item 1)", async () => {
    const tried: string[] = [];
    const fetched: typeof fetch = (url) => {
      tried.push(new URL(url instanceof Request ? url.url : url.toString()).origin);
      return Promise.resolve(new Response("{}", { status: 200 }));
    };
    const client = { clientApi: "https://discovery.example/client/v1", fetch: fetched };
    const asking = (state: "denied" | "prompt") => ({
      state: () => Promise.resolve(state),
      onGranted: () => () => undefined,
      onAsking: (listener: (isAsking: boolean) => void) => {
        listener(state === "prompt");
        return () => undefined;
      },
    });
    const isToldAsking = (reaching: Reaching): boolean => {
      let isAsking = false;
      reaching.onLocalNetworkAsking((isToldAsking) => {
        isAsking = isToldAsking;
      });
      return isAsking;
    };
    const refused = await reachCore(client, target, { localNetwork: asking("denied") });
    expect(refused.first).toEqual({ kind: "direct", origin: ipv6 });
    expect(tried).not.toContain(lan);
    tried.length = 0;
    expect(await refused.better(refused.first)).toBeUndefined();
    expect(tried).not.toContain(lan);
    // A LAN name never tried has the browser ask nothing, so the page says nothing of it (W2c item 8).
    expect(isToldAsking(refused)).toBe(false);
    // Still to ask: the first race tries it, which is what has the browser ask; the look does not.
    tried.length = 0;
    const waiting = await reachCore(client, target, { localNetwork: asking("prompt") });
    expect(tried).toContain(lan);
    tried.length = 0;
    expect(await waiting.better({ kind: "direct", origin: ipv6 })).toBeUndefined();
    expect(tried).not.toContain(lan);
    expect(isToldAsking(waiting)).toBe(true);
    const noLan = await reachCore(
      client,
      {
        ...target,
        lanUrls: [],
        directUrls: target.directUrls.filter((url) => !url.startsWith(lan)),
      },
      { localNetwork: asking("prompt") },
    );
    expect(isToldAsking(noLan)).toBe(false);
  });

  it("while the browser asks, raises its prompt with the LAN name and never waits on the answer", async () => {
    const tried: string[] = [];
    // Firefox holds the LAN name's request until the person answers its prompt: here, never.
    const fetched: typeof fetch = (url) => {
      const origin = new URL(url instanceof Request ? url.url : url.toString()).origin;
      tried.push(origin);
      return origin === lan
        ? new Promise<Response>(() => undefined)
        : Promise.resolve(new Response("{}", { status: 200 }));
    };
    // Waiting on the LAN name, the race would hold the public one for betterPathGraceMs (1 s).
    const reaching = await Promise.race([
      reachCore({ clientApi: "https://discovery.example/client/v1", fetch: fetched }, target, {
        localNetwork: {
          state: () => Promise.resolve("prompt"),
          onGranted: () => () => undefined,
          onAsking: () => () => undefined,
        },
      }),
      new Promise<"waited">((resolve) =>
        setTimeout(() => {
          resolve("waited");
        }, 500),
      ),
    ]);
    if (reaching === "waited") {
      throw new Error("the first race waited on the LAN name the browser's prompt holds");
    }
    expect(reaching.first).toEqual({ kind: "direct", origin: ipv6 });
    expect(tried).toContain(lan);
  });

  it("tries WebRTC first when the LAN name fails, the public names only after (D300 §4)", async () => {
    const tried: string[] = [];
    const fetched: typeof fetch = (url) => {
      const address = url instanceof Request ? url.url : url.toString();
      tried.push(new URL(address).origin);
      return Promise.resolve(new Response("{}", { status: 200 }));
    };
    const reaching = await reachCore(
      { clientApi: "https://discovery.example/client/v1", fetch: fetched },
      target,
    );
    expect(reaching.first).toEqual({ kind: "direct", origin: lan });
    tried.length = 0;
    // No browser WebRTC here: a connection attempt is heard, and fails as one through no path would.
    vi.stubGlobal("RTCPeerConnection", function noWebRTC(): never {
      tried.push("webrtc");
      throw new Error("no WebRTC in this test");
    });
    try {
      expect(await reaching.another({ kind: "direct", origin: lan })).toEqual({
        kind: "direct",
        origin: ipv6,
      });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(tried[0]).toBe("webrtc");
    expect(tried).toContain(ipv6);
    tried.length = 0;
    expect(await reaching.another({ kind: "direct", origin: ipv6 })).toEqual({
      kind: "direct",
      origin: lan,
    });
    expect(tried).not.toContain("webrtc");
  });

  it("at home, never takes a public name for better than WebRTC, only the LAN name (D300 §4)", async () => {
    let isLanBlocked = false;
    const fetched: typeof fetch = (url) => {
      const address = url instanceof Request ? url.url : url.toString();
      return address.startsWith(lan) && isLanBlocked
        ? Promise.reject(new TypeError("NetworkError when attempting to fetch resource."))
        : Promise.resolve(new Response("{}", { status: 200 }));
    };
    const reaching = await reachCore(
      { clientApi: "https://discovery.example/client/v1", fetch: fetched },
      target,
    );
    expect(reaching.first).toEqual({ kind: "direct", origin: lan });
    // The page went to WebRTC once its LAN name failed: Firefox's prompt, or its service worker.
    isLanBlocked = true;
    const overWebrtc = { kind: "webrtc", transport: {} } as unknown as Reached;
    expect(await reaching.better(overWebrtc)).toBeUndefined();
    isLanBlocked = false;
    expect(await reaching.better(overWebrtc)).toEqual({ kind: "direct", origin: lan });
  });
});

describe("WebRTC beside the first race (D414 §4; RFC 8305's Happy Eyeballs)", () => {
  const ipv6 = "https://2a00-1.k7xq2.zone.example";
  const target: Target = {
    coreId: "k7xq2",
    fingerprint,
    held: { bootstrapToken: "a-bootstrap-token" },
    key: new Uint8Array(32),
    iceServers: [],
    directUrls: [ipv6],
    lanUrls: [],
  };
  const granted = {
    state: () => Promise.resolve("granted" as const),
    onGranted: () => () => undefined,
    onAsking: () => () => undefined,
  };

  /** When, after the race began, WebRTC was first tried, its name answering after answerMs or never. */
  async function webrtcTriedAfter(answerMs: number | "never"): Promise<number | undefined> {
    let triedMonoMs: number | undefined;
    // No browser WebRTC here: a connection attempt is heard, and fails as one through no path would.
    vi.stubGlobal("RTCPeerConnection", function noWebRTC(): never {
      triedMonoMs ??= performance.now();
      throw new Error("no WebRTC in this test");
    });
    const fetched: typeof fetch = () =>
      answerMs === "never"
        ? new Promise<Response>(() => undefined) // its packets vanish
        : new Promise((resolve) => {
            setTimeout(() => {
              resolve(new Response("{}", { status: 200 }));
            }, answerMs);
          });
    const startedMs = performance.now();
    const reaching = reachCore(
      { clientApi: "https://discovery.example/client/v1", fetch: fetched },
      target,
      { localNetwork: granted },
    );
    reaching.catch(() => undefined);
    try {
      await new Promise((resolve) => setTimeout(resolve, webrtcAfterMs * 3));
    } finally {
      vi.unstubAllGlobals();
    }
    return triedMonoMs === undefined ? undefined : triedMonoMs - startedMs;
  }

  it("starts WebRTC 250 ms in where no name has answered, not after the name's 3 s", async () => {
    const afterMs = await webrtcTriedAfter("never");
    expect(afterMs).toBeGreaterThanOrEqual(webrtcAfterMs - 10);
    expect(afterMs).toBeLessThan(webrtcAfterMs * 3);
  });

  it("starts no WebRTC where a name answers first, as the LAN name does at home", async () => {
    expect(await webrtcTriedAfter(20)).toBeUndefined();
  });
});

describe("the discovery's IPv6 probe in the first race (D398 §7)", () => {
  const ipv6 = "https://2a00-1.k7xq2.zone.example";
  const probe = "https://v6probe.zone.example/";
  const client = (isProbeAnswering: boolean, asked: string[]) => ({
    clientApi: "https://discovery.example/client/v1",
    fetch: ((url, init) => {
      const address = url instanceof Request ? url.url : url.toString();
      asked.push(`${address} ${init?.mode ?? ""} ${init?.cache ?? ""}`);
      if (address === probe) {
        return isProbeAnswering
          ? Promise.resolve(new Response(null, { status: 200 }))
          : new Promise<Response>(() => undefined);
      }
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) satisfies typeof fetch,
  });
  const targetOf = (named: Partial<Target>): Target => ({
    coreId: "k7xq2",
    fingerprint,
    held: { bootstrapToken: "a-bootstrap-token" },
    key: new Uint8Array(32),
    iceServers: [],
    directUrls: [ipv6],
    lanUrls: [],
    ...named,
  });
  const granted = {
    state: () => Promise.resolve("granted" as const),
    onGranted: () => () => undefined,
    onAsking: () => () => undefined,
  };

  it("fetches the probe beside the race, uncached and without CORS, and tells what it judged", async () => {
    const asked: string[] = [];
    const tellIpv6Probe = vi.fn();
    const reaching = await reachCore(
      client(true, asked),
      targetOf({ ipv6Probe: probe, tellIpv6Probe }),
      { localNetwork: granted },
    );
    expect(reaching.first).toEqual({ kind: "direct", origin: ipv6 });
    expect(asked).toContain(`${probe} no-cors no-store`);
    await vi.waitFor(() => {
      expect(tellIpv6Probe).toHaveBeenCalledWith("yes");
    });
  });

  it("never waits on a probe that does not end", async () => {
    const tellIpv6Probe = vi.fn();
    const reaching = await reachCore(
      client(false, []),
      targetOf({ ipv6Probe: probe, tellIpv6Probe }),
      { localNetwork: granted },
    );
    expect(reaching.first).toEqual({ kind: "direct", origin: ipv6 });
    expect(tellIpv6Probe).not.toHaveBeenCalled();
  });

  it("fetches nothing more when the discovery named no probe", async () => {
    const asked: string[] = [];
    await reachCore(client(true, asked), targetOf({}), { localNetwork: granted });
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((each) => each.startsWith(`${ipv6}/`))).toBe(true);
  });
});
