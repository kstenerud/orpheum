// SPDX-License-Identifier: MPL-2.0

// @vitest-environment happy-dom
import { mediaCarrierOf } from "@orpheum/sdk/media-carrier";
import { ownMediaLoadsSender } from "@orpheum/sdk/media-credentials";
import { describe, expect, it } from "vitest";

import {
  ownOriginPathBack,
  reachesUnderLoader,
  signMediaUnder,
  takeMediaCarriers,
} from "./client-reaches.ts";
import { loaderMajor, loaderMinor, type OrpheumLoader } from "./loader-interface.ts";
import { createSession } from "./session.ts";

const nothing = (): (() => void) => () => undefined;

/** A loader whose every part is a stand-in, the browser's asking among them as given. */
function loaderWith(onLocalNetworkAsking?: OrpheumLoader["onLocalNetworkAsking"]): OrpheumLoader {
  return {
    major: loaderMajor,
    minor: loaderMinor,
    core: { coreId: "k7xq2", fingerprint: "a-fingerprint", realm: "karlnas" },
    fetch: () => Promise.resolve(new Response("{}")),
    openTogetherSocket: () => {
      throw new Error("no socket in this test");
    },
    onPathMove: nothing,
    session: createSession(undefined),
    setMediaCredentials: () => undefined,
    switchHousehold: () => undefined,
    ...(onLocalNetworkAsking === undefined ? {} : { onLocalNetworkAsking }),
  };
}

describe("how the app reaches its core under a discovery's loader (D308)", () => {
  it("takes the loader's word on whether the browser asks for the local network, and none from an older loader (W2c item 8)", () => {
    const told: boolean[] = [];
    const asking: OrpheumLoader["onLocalNetworkAsking"] = (listener) => {
      listener(true);
      return () => undefined;
    };
    const reaches = reachesUnderLoader(loaderWith(asking), document);
    reaches.onLocalNetworkAsking?.((isAsking) => {
      told.push(isAsking);
    });
    expect(told).toEqual([true]);
    expect(reachesUnderLoader(loaderWith(), document).onLocalNetworkAsking).toBeUndefined();
  });

  it("takes the first read the loader hands, unread, and none from an older loader (D723 §2)", () => {
    expect(
      reachesUnderLoader({ ...loaderWith(), firstRead: '{"me":{}}' }, document).firstRead,
    ).toBe('{"me":{}}');
    expect(reachesUnderLoader(loaderWith(), document).firstRead).toBeUndefined();
  });

  it("takes the dead ends' site the loader hands, and none from an older loader, whose dead ends say the page can be closed (D807 §2, §4)", () => {
    expect(
      reachesUnderLoader({ ...loaderWith(), deadEndSite: "https://orpheum-app.com/" }, document)
        .deadEndSite,
    ).toBe("https://orpheum-app.com/");
    expect(reachesUnderLoader(loaderWith(), document).deadEndSite).toBeUndefined();
  });

  it("takes the loader's word on whether it leaves for the discovery's sign-in once signed out, and a realm's from an older loader (the owner, 2026-10-30)", () => {
    const linkAlone = { coreId: "k7xq2", fingerprint: "a-fingerprint", realm: undefined };
    expect(
      reachesUnderLoader(
        { ...loaderWith(), core: linkAlone, willLeaveWhenSignedOut: true },
        document,
      ).willLeaveWhenSignedOut,
    ).toBe(true);
    expect(
      reachesUnderLoader({ ...loaderWith(), core: linkAlone }, document).willLeaveWhenSignedOut,
    ).toBe(false);
    expect(reachesUnderLoader(loaderWith(), document).willLeaveWhenSignedOut).toBe(true);
  });

  it("takes the loader's word on whether its media go over WebRTC, and HTTP from an older loader (the efficiency audit, finding 1)", () => {
    let inUse: "direct" | "webrtc" = "webrtc";
    const reaches = reachesUnderLoader({ ...loaderWith(), pathInUse: () => inUse }, document);
    expect(reaches.pathMoves.isOverWebrtc()).toBe(true);
    inUse = "direct";
    expect(reaches.pathMoves.isOverWebrtc()).toBe(false);
    expect(reachesUnderLoader(loaderWith(), document).pathMoves.isOverWebrtc()).toBe(false);
  });

  it("takes the loader's word on the core's name its requests reach directly, and none over WebRTC (the AirPlay lab, 2026-11-13)", () => {
    const lanName = "https://192-168-1-2.k7xq2.orpheum-core.com:8443";
    let origin: string | undefined = lanName;
    const reaches = reachesUnderLoader(
      { ...loaderWith(), directOriginInUse: () => origin },
      document,
    );
    expect(reaches.pathMoves.directOrigin?.()).toBe(lanName);
    origin = undefined;
    expect(reaches.pathMoves.directOrigin?.()).toBeUndefined();
  });

  it("names what carries a media load by the loader's word, and its own from an older loader (the Fire TV on staging, 2026-10-29)", () => {
    const chunk = "https://client.example/api/v1/bytes/media/chunks/t/00001.m4s";
    takeMediaCarriers(loaderWith());
    expect(mediaCarrierOf(chunk)).toBe("http");
    takeMediaCarriers({
      ...loaderWith(),
      mediaCarrierOf: (url) =>
        url === chunk ? "WebRTC connection 2, up 41 s, 3 under way, last bytes 5512 ms ago" : "",
    });
    expect(mediaCarrierOf(chunk)).toBe(
      "WebRTC connection 2, up 41 s, 3 under way, last bytes 5512 ms ago",
    );
  });

  it("hears the way to the core back by the loader's word, and the browser back online from an older loader (VQ130)", () => {
    let told = 0;
    const hear = (): void => {
      told += 1;
    };
    const backListeners: (() => void)[] = [];
    const reaches = reachesUnderLoader(
      {
        ...loaderWith(),
        onPathBack: (listener) => {
          backListeners.push(listener);
          return () => undefined;
        },
      },
      document,
    );
    reaches.onPathBack(hear);
    for (const listener of backListeners) {
      listener();
    }
    expect(told).toBe(1);
    const stop = reachesUnderLoader(loaderWith(), document).onPathBack(hear);
    window.dispatchEvent(new Event("online"));
    expect(told).toBe(2);
    stop();
    window.dispatchEvent(new Event("online"));
    expect(told).toBe(2);
  });

  it("hears the way to the core back on its own origin by the browser, then by the WebRTC transport its requests moved onto (the owner's phone, 2026-11-15)", () => {
    let told = 0;
    const pathBack = ownOriginPathBack();
    const stop = pathBack.listen(() => {
      told += 1;
    });
    window.dispatchEvent(new Event("online"));
    expect(told).toBe(1);
    const transportListeners = new Set<() => void>();
    pathBack.moveTo({
      onBack: (listener) => {
        transportListeners.add(listener);
        return () => {
          transportListeners.delete(listener);
        };
      },
    });
    // The transport hears the browser itself: the browser's word alone is no longer told twice.
    window.dispatchEvent(new Event("online"));
    expect(told).toBe(1);
    for (const listener of transportListeners) {
      listener(); // a connection up after a time with none
    }
    expect(told).toBe(2);
    stop();
    for (const listener of transportListeners) {
      listener();
    }
    expect(told).toBe(2);
  });

  it("names the core as its discovery finds it, for a cast receiver to reach from away, and none without a discovery (the 11-05 batch's item 10)", () => {
    const page = document.implementation.createHTMLDocument("client");
    expect(reachesUnderLoader(loaderWith(), page).throughDiscovery).toBeUndefined();
    const meta = page.createElement("meta");
    meta.setAttribute("name", "orpheum-discovery-client-api");
    meta.setAttribute("content", "https://api.example/client/v1");
    page.head.append(meta);
    expect(reachesUnderLoader(loaderWith(), page).throughDiscovery).toEqual({
      clientApi: "https://api.example/client/v1",
      coreId: "k7xq2",
      fingerprint: "a-fingerprint",
    });
  });

  it("names the media's credentials to the loader, and sends the page's own media loads the loader's way with them (D627)", async () => {
    const sent: string[] = [];
    const named: unknown[] = [];
    const loader: OrpheumLoader = {
      ...loaderWith(),
      fetch: (request) => {
        sent.push(`${request.url} as ${String(request.headers.get("Authorization"))}`);
        return Promise.resolve(new Response("bytes"));
      },
      setMediaCredentials: (credentials) => {
        named.push(credentials());
      },
    };
    signMediaUnder(loader, () => ({ token: "t1", viewer: undefined }));
    expect(named).toEqual([{ token: "t1", viewer: undefined }]);
    await ownMediaLoadsSender()?.(new Request("https://app.example/api/v1/chunks/x"));
    expect(sent).toEqual(["https://app.example/api/v1/chunks/x as Bearer t1"]);
  });

  it("sends the app's requests the loader's way, and names the realm it reached", async () => {
    const loader = loaderWith();
    const reaches = reachesUnderLoader(loader, document);
    expect(reaches.fetch).toBe(loader.fetch);
    expect(reaches.realm).toBe("karlnas");
    expect(await (await reaches.fetch(new Request("https://core.example/api/v1/me"))).text()).toBe(
      "{}",
    );
  });
});
