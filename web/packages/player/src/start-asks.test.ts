// SPDX-License-Identifier: MPL-2.0

import type {
  FragmentLoaderContext,
  HlsConfig,
  LoaderCallbacks,
  LoaderContext,
  LoaderStats,
} from "hls.js";
import { LoaderContextType, PlaylistLevelType } from "hls.js";
import { describe, expect, it, vi } from "vitest";

import { chunkLoader } from "./chunk-hls.ts";
import { SoundShift } from "./audio-shift.ts";
import { LinkWaits } from "./link-wait.ts";
import type { LoaderClass } from "./link-shaping.ts";
import { freshStats } from "./loaded-playlists.ts";
import { askStartAhead, firstLoadsOf } from "./start-asks.ts";
import { StartReadAhead } from "./start-read-ahead.ts";

vi.stubGlobal("location", new URL("https://core.test/play/1"));

const base = "https://core.test/api/v1/bytes/media/chunks/token";

/** A stream's playlist of three 10 s chunks after its init. */
function playlistOf(stream: string): { url: string; text: string } {
  const chunks = ["00000", "00001", "00002"].map((name) => `#EXTINF:10.000,\n${name}.m4s`);
  return {
    url: `${base}/${stream}/index.m3u8`,
    text: ["#EXTM3U", '#EXT-X-MAP:URI="init.mp4"', ...chunks, "#EXT-X-ENDLIST"].join("\n"),
  };
}

/** A fetch that answers each address by answers, 404 any other, and says what it was asked. */
function fetchAnswering(answers: Record<string, Response>): {
  fetch: (request: Request) => Promise<Response>;
  asked: string[];
} {
  const asked: string[] = [];
  return {
    asked,
    fetch: (request) => {
      asked.push(request.url.replace(`${base}/`, ""));
      return Promise.resolve(answers[request.url] ?? new Response(null, { status: 404 }));
    },
  };
}

/** The carrier's loads asked, by address: a stand-in for hls.js's loader that never answers. */
function standInCarrier(): { carrier: LoaderClass; asked: string[] } {
  const asked: string[] = [];
  const carrier = class {
    context: LoaderContext | null = null;
    stats = freshStats();
    destroy(): void {
      // nothing held
    }
    abort(): void {
      // nothing under way
    }
    load(context: LoaderContext): void {
      asked.push(context.url.replace(`${base}/`, ""));
    }
  } as unknown as LoaderClass;
  return { carrier, asked };
}

/** What a load of url by the chunk loader over asks' chunks hears, once what was asked has settled. */
async function loadedBy(
  playlists: object,
  carrier: LoaderClass,
  url: string,
): Promise<{ bytes: number | undefined; stats: LoaderStats | undefined }> {
  const loaderClass = chunkLoader(
    {
      soundShift: new SoundShift(),
      readAhead: new StartReadAhead(),
      linkWaits: new LinkWaits(() => 0),
      startPlaylists: playlists,
    },
    carrier,
  );
  const loader = new loaderClass({} as HlsConfig);
  const heard: { bytes: number | undefined; stats: LoaderStats | undefined } = {
    bytes: undefined,
    stats: undefined,
  };
  const callbacks = {
    onSuccess: (response, stats) => {
      heard.bytes = (response.data as ArrayBuffer).byteLength;
      heard.stats = stats;
    },
    onError: () => undefined,
    onTimeout: () => undefined,
  } satisfies LoaderCallbacks<LoaderContext>;
  await new Promise((resolve) => setTimeout(resolve, 0));
  loader.load(
    {
      url,
      responseType: "arraybuffer",
      type: LoaderContextType.MANIFEST,
      frag: { type: PlaylistLevelType.MAIN, sn: 1, stats: {} },
    } as unknown as FragmentLoaderContext,
    { loadPolicy: { maxTimeToFirstByteMs: 0, maxLoadTimeMs: 0 } } as never,
    callbacks,
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  return heard;
}

describe("the chunks a playlist's player loads first", () => {
  it("are its init and the chunk holding where it starts, a chunk's very start being that chunk's (D626)", () => {
    const picture = playlistOf("picture");
    const named = (positionSeconds: number): string[] =>
      firstLoadsOf(picture, positionSeconds).map((url) => url.replace(`${base}/`, ""));
    expect(named(0)).toEqual(["picture/init.mp4", "picture/00000.m4s"]);
    expect(named(9.9)).toEqual(["picture/init.mp4", "picture/00000.m4s"]);
    expect(named(10)).toEqual(["picture/init.mp4", "picture/00001.m4s"]);
    expect(named(500)).toEqual(["picture/init.mp4", "picture/00002.m4s"]);
    expect(firstLoadsOf({ url: picture.url, text: "#EXTM3U" }, 0)).toEqual([]);
  });
});

describe("a start's first chunks, asked as it is answered (D627)", () => {
  it("are asked for once, the picture's and the sound's, and each is handed to hls.js's load of it unasked", async () => {
    const playlists = { picture: playlistOf("picture"), sound: playlistOf("sound0") };
    const served = fetchAnswering({
      [`${base}/picture/00001.m4s`]: new Response(new Uint8Array(1200)),
    });
    askStartAhead(playlists, 12, served);
    askStartAhead(playlists, 12, served);
    expect(served.asked).toEqual([
      "picture/init.mp4",
      "picture/00001.m4s",
      "sound0/init.mp4",
      "sound0/00001.m4s",
    ]);
    const { carrier, asked } = standInCarrier();
    const heard = await loadedBy(playlists, carrier, `${base}/picture/00001.m4s`);
    expect(heard.bytes).toBe(1200);
    expect(heard.stats?.loaded).toBe(1200);
    expect(heard.stats?.loading.end).toBeGreaterThan(0);
    expect(asked).toEqual([]);
    // Taken once: hls.js's next ask for it is its carrier's.
    await loadedBy(playlists, carrier, `${base}/picture/00001.m4s`);
    expect(asked).toEqual(["picture/00001.m4s"]);
  });

  it("are taken by a player made before the page asked for them", async () => {
    const playlists = { picture: playlistOf("picture") };
    const { carrier, asked } = standInCarrier();
    await loadedBy(playlists, carrier, `${base}/picture/init.mp4`);
    expect(asked).toEqual(["picture/init.mp4"]);
    askStartAhead(
      playlists,
      0,
      fetchAnswering({ [`${base}/picture/00000.m4s`]: new Response(new Uint8Array(7)) }),
    );
    expect((await loadedBy(playlists, carrier, `${base}/picture/00000.m4s`)).bytes).toBe(7);
    expect(asked).toEqual(["picture/init.mp4"]);
  });

  it("leaves a chunk not answered 200, one being made among them, and one never asked ahead, to hls.js's own ask", async () => {
    const playlists = { picture: playlistOf("picture") };
    askStartAhead(
      playlists,
      0,
      fetchAnswering({
        [`${base}/picture/00000.m4s`]: new Response(null, { status: 425 }),
      }),
    );
    const { carrier, asked } = standInCarrier();
    const made = await loadedBy(playlists, carrier, `${base}/picture/00000.m4s`);
    expect(made.bytes).toBeUndefined();
    await loadedBy(playlists, carrier, `${base}/picture/00002.m4s`);
    expect(asked).toEqual(["picture/00000.m4s", "picture/00002.m4s"]);
  });
});
