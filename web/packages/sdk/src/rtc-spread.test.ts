// SPDX-License-Identifier: MPL-2.0

import { describe, expect, it } from "vitest";

import { maxMessageBytes, type ChannelLike, type ChannelListener } from "./rtc-request.ts";
import { fetchSpread, firstPartBytes, isSpreadable } from "./rtc-spread.ts";
import { RtcTransport, type PeerLike } from "./rtc-transport.ts";
import type { DataChannelState } from "./rtc-types.ts";

const chunkUrl = "https://app.example/api/v1/bytes/media/chunks/tok/q4000k1080p/00007.m4s";

/** A chunk of length bytes, each byte its place's own, so a part out of place shows. */
function chunkOf(length: number): Uint8Array<ArrayBuffer> {
  const chunk = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    chunk[index] = (index * 7 + (index >> 16)) % 251;
  }
  return chunk;
}

/**
 * Whether response's body is chunk, byte for byte: compared here, as a matcher's diff of megabytes
 * takes seconds.
 */
async function isWhole(response: Response, chunk: Uint8Array): Promise<boolean> {
  const body = new Uint8Array(await response.arrayBuffer());
  return body.length === chunk.length && body.every((byte, index) => byte === chunk[index]);
}

/** The first and last byte a Range header asks for, the last the chunk's where it asks to the end or past it. */
function rangeOf(header: string | null, length: number): [number, number] | undefined {
  const asked = /^bytes=(\d+)-(\d*)$/.exec(header ?? "");
  if (asked === null) {
    return undefined;
  }
  const to = asked[2] === "" ? length - 1 : Math.min(Number(asked[2]), length - 1);
  return [Number(asked[1]), to];
}

/** The core's answer to request for chunk: its part, as the route answers a Range, or the whole. */
function answerOf(request: Request, chunk: Uint8Array<ArrayBuffer>): Response {
  const range = rangeOf(request.headers.get("Range"), chunk.length);
  if (range === undefined) {
    return new Response(chunk, { headers: { "Content-Length": String(chunk.length) } });
  }
  const [from, to] = range;
  if (from >= chunk.length) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${String(chunk.length)}` },
    });
  }
  return new Response(chunk.slice(from, to + 1), {
    status: 206,
    headers: {
      "Content-Type": "video/iso.segment",
      "Content-Range": `bytes ${String(from)}-${String(to)}/${String(chunk.length)}`,
      "Content-Length": String(to - from + 1),
    },
  });
}

/** A send that answers each part from chunk, keeping the ranges asked for. */
function serving(chunk: Uint8Array<ArrayBuffer>): {
  readonly send: (request: Request) => Promise<Response>;
  readonly asked: (string | null)[];
} {
  const asked: (string | null)[] = [];
  return {
    asked,
    send: (request) => {
      asked.push(request.headers.get("Range"));
      return Promise.resolve(answerOf(request, chunk));
    },
  };
}

describe("which requests are spread (D613)", () => {
  it("spreads a GET of a film's chunk asked for whole, and nothing else", () => {
    expect(isSpreadable(new Request(chunkUrl))).toBe(true);
    const whole = [
      "https://app.example/api/v1/bytes/media/chunks/tok/q4000k1080p/init.mp4",
      "https://app.example/api/v1/bytes/media/chunks/tok/q4000k1080p/stream.m3u8",
      "https://app.example/api/v1/bytes/media/chunks/tok/master.m3u8",
      "https://app.example/api/v1/bytes/media/direct/tok",
      "https://app.example/api/v1/library/items",
    ];
    for (const url of whole) {
      expect(isSpreadable(new Request(url))).toBe(false);
    }
    expect(isSpreadable(new Request(chunkUrl, { headers: [["Range", "bytes=0-9"]] }))).toBe(false);
    // A download paced while a voice is live is wanted even, not fast (D262 §2).
    expect(isSpreadable(new Request(chunkUrl, { headers: { "Orpheum-Pace-Kbps": "900" } }))).toBe(
      false,
    );
    expect(isSpreadable(new Request(chunkUrl, { method: "HEAD" }))).toBe(false);
  });
});

describe("a chunk fetched in parts (D613)", () => {
  it("asks for a large chunk in parts, one for each connection after the first, and joins them in order", async () => {
    const chunk = chunkOf(firstPartBytes * 5 + 123);
    const { send, asked } = serving(chunk);
    const response = await fetchSpread({ request: new Request(chunkUrl), send, connections: 4 });
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Length")).toBe(String(chunk.length));
    expect(response.headers.get("Content-Range")).toBeNull();
    expect(response.headers.get("Content-Type")).toBe("video/iso.segment");
    expect(await isWhole(response, chunk)).toBe(true);
    expect(asked).toHaveLength(5);
    expect(asked[0]).toBe(`bytes=0-${String(firstPartBytes - 1)}`);
  });

  it("asks for every part at once when the chunk's expected length is given, the last to its end", async () => {
    const expected = firstPartBytes * 4;
    for (const length of [expected, expected + 70_001, expected * 3, firstPartBytes * 2 + 5, 77]) {
      const chunk = chunkOf(length);
      const asked: (string | null)[] = [];
      let headsOut = 0;
      const send = async (request: Request): Promise<Response> => {
        asked.push(request.headers.get("Range"));
        // No part's answer comes before every part is asked for.
        await Promise.resolve();
        headsOut += 1;
        expect(asked).toHaveLength(4);
        return answerOf(request, chunk);
      };
      const response = await fetchSpread(
        { request: new Request(chunkUrl), send, connections: 4 },
        expected,
      );
      expect(headsOut).toBe(4);
      expect(asked).toEqual([
        `bytes=0-${String(firstPartBytes - 1)}`,
        `bytes=${String(firstPartBytes)}-${String(firstPartBytes * 2 - 1)}`,
        `bytes=${String(firstPartBytes * 2)}-${String(firstPartBytes * 3 - 1)}`,
        `bytes=${String(firstPartBytes * 3)}-`,
      ]);
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Length")).toBe(String(length));
      expect(await isWhole(response, chunk)).toBe(true);
    }
  });

  it("returns the first part's answer as it came when parts asked for at once meet a chunk not made yet", async () => {
    const early = await fetchSpread(
      {
        request: new Request(chunkUrl),
        send: () => Promise.resolve(new Response("ask again", { status: 425 })),
        connections: 4,
      },
      firstPartBytes * 4,
    );
    expect(early.status).toBe(425);
    expect(await early.text()).toBe("ask again");
  });

  it("takes a chunk no longer than its first part whole from it, asking nothing more", async () => {
    const chunk = chunkOf(firstPartBytes - 1);
    const { send, asked } = serving(chunk);
    const response = await fetchSpread({ request: new Request(chunkUrl), send, connections: 4 });
    expect(asked).toHaveLength(1);
    expect(response.status).toBe(200);
    expect(await isWhole(response, chunk)).toBe(true);
  });

  it("returns the first part's answer as it came when it is no part: a chunk not made yet, or a core that sends it whole", async () => {
    const early = await fetchSpread({
      request: new Request(chunkUrl),
      send: () => Promise.resolve(new Response("ask again", { status: 425 })),
      connections: 4,
    });
    expect(early.status).toBe(425);
    expect(await early.text()).toBe("ask again");
    const chunk = chunkOf(firstPartBytes * 3);
    const whole = await fetchSpread({
      request: new Request(chunkUrl),
      send: (request) => Promise.resolve(answerOf(new Request(request.url), chunk)),
      connections: 4,
    });
    expect(whole.status).toBe(200);
    expect(await isWhole(whole, chunk)).toBe(true);
  });

  it("fails the chunk as one request would when a later part fails before its head, or is refused", async () => {
    const chunk = chunkOf(firstPartBytes * 4);
    const lost = new Error("the channel closed before its response ended");
    const failing = (failure: (request: Request) => Promise<Response>) => {
      let sent = 0;
      return (request: Request): Promise<Response> => {
        sent += 1;
        return sent === 3 ? failure(request) : Promise.resolve(answerOf(request, chunk));
      };
    };
    await expect(
      fetchSpread({
        request: new Request(chunkUrl),
        send: failing(() => Promise.reject(lost)),
        connections: 4,
      }),
    ).rejects.toBe(lost);
    const refused = await fetchSpread({
      request: new Request(chunkUrl),
      send: failing(() => Promise.resolve(new Response("node silent", { status: 503 }))),
      connections: 4,
    });
    expect(refused.status).toBe(503);
    expect(await refused.text()).toBe("node silent");
  });

  it("fails the chunk's body when a part's body breaks off", async () => {
    const chunk = chunkOf(firstPartBytes * 4);
    let sent = 0;
    const response = await fetchSpread({
      request: new Request(chunkUrl),
      send: (request) => {
        sent += 1;
        const answer = answerOf(request, chunk);
        if (sent !== 2) {
          return Promise.resolve(answer);
        }
        const broken = new ReadableStream<Uint8Array>({
          start: (controller) => {
            controller.enqueue(new Uint8Array(10));
            controller.error(new Error("the part broke off"));
          },
        });
        return Promise.resolve(new Response(broken, { status: 206, headers: answer.headers }));
      },
      connections: 4,
    });
    await expect(response.arrayBuffer()).rejects.toThrow("the part broke off");
  });
});

/** A data channel on which the test plays a core serving chunk, answering each head as the route would. */
class ServingChannel implements ChannelLike {
  readyState: DataChannelState = "open";
  private listener: ChannelListener | undefined;

  constructor(private readonly chunk: Uint8Array<ArrayBuffer>) {}

  send(data: string | ArrayBuffer): void {
    if (typeof data !== "string" || data.includes("credit")) {
      return;
    }
    const head = JSON.parse(data) as { path: string; headers: Record<string, string[]> };
    const answer = answerOf(
      new Request(`https://app.example${head.path}`, {
        headers: Object.entries(head.headers).map(([name, [value]]): [string, string] => [
          name,
          value ?? "",
        ]),
      }),
      this.chunk,
    );
    setTimeout(() => {
      void this.answer(answer);
    }, 0);
  }

  private async answer(response: Response): Promise<void> {
    const headers: Record<string, string[]> = {};
    response.headers.forEach((value, name) => {
      headers[name] = [value];
    });
    this.listener?.message(JSON.stringify({ status: response.status, headers }));
    const body = new Uint8Array(await response.arrayBuffer());
    for (let at = 0; at < body.length; at += maxMessageBytes) {
      this.listener?.message(body.slice(at, at + maxMessageBytes).buffer);
    }
    this.listener?.message(new ArrayBuffer(0));
  }

  close(): void {
    this.listener?.close();
  }

  listen(listener: ChannelListener): void {
    this.listener = listener;
  }
}

/** A connection serving chunk, counting the channels opened on it. */
class ServingPeer implements PeerLike {
  channels = 0;

  constructor(private readonly chunk: Uint8Array<ArrayBuffer>) {}

  createDataChannel(): ChannelLike {
    this.channels += 1;
    return new ServingChannel(this.chunk);
  }

  close(): void {
    // Nothing to close.
  }
}

describe("the transport's chunks (D613)", () => {
  it("fetches a large chunk in parts over more than one connection, and it arrives as it was", async () => {
    const chunk = chunkOf(firstPartBytes * 6 + 5);
    const peers = Array.from({ length: 4 }, () => new ServingPeer(chunk));
    const transport = new RtcTransport(peers);
    const response = await transport.fetch(new Request(chunkUrl));
    expect(await isWhole(response, chunk)).toBe(true);
    expect(peers.every((peer) => peer.channels >= 1)).toBe(true);
    transport.close();
  });

  it("sends a small request, and a chunk on a transport of one connection, whole on one", async () => {
    const chunk = chunkOf(firstPartBytes * 6);
    const peers = Array.from({ length: 4 }, () => new ServingPeer(chunk));
    const transport = new RtcTransport(peers);
    await (
      await transport.fetch(new Request(chunkUrl.replace("00007.m4s", "init.mp4")))
    ).arrayBuffer();
    expect(peers.map((peer) => peer.channels)).toEqual([1, 0, 0, 0]);
    transport.close();
    const alone = new ServingPeer(chunk);
    const one = new RtcTransport([alone]);
    expect(await isWhole(await one.fetch(new Request(chunkUrl)), chunk)).toBe(true);
    expect(alone.channels).toBe(1);
    one.close();
  });

  it("grows to its size, and no further, while large chunks come, and not for small ones", async () => {
    const opened: ServingPeer[] = [];
    const transportFor = (chunk: Uint8Array<ArrayBuffer>): RtcTransport =>
      new RtcTransport([new ServingPeer(chunk)], {
        size: 4,
        open: () => {
          const peer = new ServingPeer(chunk);
          opened.push(peer);
          return Promise.resolve(peer);
        },
      });
    const small = transportFor(chunkOf(firstPartBytes));
    for (let index = 0; index < 3; index += 1) {
      await (await small.fetch(new Request(chunkUrl))).arrayBuffer();
    }
    expect(small.size).toBe(1);
    expect(opened).toHaveLength(0);
    small.close();
    const large = transportFor(chunkOf(firstPartBytes * 5));
    for (let index = 0; index < 6; index += 1) {
      await (await large.fetch(new Request(chunkUrl))).arrayBuffer();
      expect(large.size).toBeLessThanOrEqual(4);
    }
    expect(large.size).toBe(4);
    expect(opened).toHaveLength(3);
    // Each part on a connection of its own: the last chunk's four parts went one to each.
    expect(opened.every((peer) => peer.channels >= 1)).toBe(true);
    large.close();
  });
});
