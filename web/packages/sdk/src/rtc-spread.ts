// SPDX-License-Identifier: MPL-2.0

/**
 * A large chunk of a film fetched in parts over several WebRTC connections (D613). One connection is
 * one SCTP association, whose congestion window bounds what it carries over a long or lossy path; the
 * parts of one chunk, asked for by Range on different connections, are carried by as many windows at
 * once, and joined in order into the one response the player asked for.
 */

import { apiPrefix } from "./client.ts";
import type { operations } from "./gen/api.ts";

/** The headers a film's chunk is asked for with, as the API declares them. */
type ChunkHeaders = NonNullable<operations["getChunkFile"]["parameters"]["header"]>;

/** The header a chunk's part is asked for in, checked against the API's declaration of the route. */
const rangeHeaderName: "Range" = "Range" satisfies keyof ChunkHeaders;

/**
 * The header a player whose person's voice is live asks for its download to be paced in (the core's
 * PaceHeader, D262 §2): such a download is wanted slow and even, so it is never spread.
 */
const paceHeaderName = "Orpheum-Pace-Kbps";

/**
 * The first part asked of a chunk, which learns its whole length (Content-Range): a chunk no longer
 * than it comes whole in it, on one connection, as before; the rest of a longer one is asked for in
 * parts on the other connections once its head says how long it is, and this part's bytes come on
 * the first while those heads are awaited.
 */
export const firstPartBytes: number = 512 * 1024;

/**
 * The longest chunk whose parts are read ahead of the player, each as it arrives, so a part waiting
 * its turn does not hold back its connection: a chunk is a few megabytes, and one longer than this is
 * fetched in two parts read only in turn, so no film is held in memory.
 */
export const spreadMostBytes: number = 64 * 1024 * 1024;

/** A chunk of a film's picture or sound, as the core's getChunkFile route names it: not its init or playlist. */
const chunkPath = new RegExp(`^${apiPrefix}/bytes/media/chunks/[^/]+/[^/]+/\\d+\\.m4s$`);

/**
 * Whether request is one to spread: a GET of a film's chunk asking for the whole of it, not paced.
 * Every other request, an API call, an image, a playlist, an init, a part already asked for, goes
 * whole on one connection.
 */
export function isSpreadable(request: Request): boolean {
  return (
    request.method === "GET" &&
    !request.headers.has(rangeHeaderName) &&
    !request.headers.has(paceHeaderName) &&
    chunkPath.test(new URL(request.url).pathname)
  );
}

/** A part of a chunk asked for: its first byte and its last, Infinity for the chunk's end wherever it is. */
interface Part {
  readonly from: number;
  readonly to: number;
}

/** The most renditions whose last chunk's length is kept: a film's picture and sound, and a switch of either. */
const renditionsKept = 8;

/**
 * The length of the last chunk fetched of each rendition, which the next one's parts are sized by:
 * a rendition's chunks are of a like length, so its next can be asked for in parts at once, with no
 * wait to learn how long it is (fetchSpread).
 */
export class ChunkLengths {
  private readonly byRendition = new Map<string, number>();

  /**
   * Fetches spread's chunk in parts sized by its rendition's last, whole where there is one
   * connection, and keeps its length for the next.
   */
  async fetch(spread: Spread): Promise<Response> {
    const { request, send, connections } = spread;
    const response =
      connections < 2 ? await send(request) : await fetchSpread(spread, this.expected(request.url));
    this.learn(request.url, response);
    return response;
  }

  /** The length the chunk at url is expected to have, its rendition's last; undefined before one came. */
  expected(url: string): number | undefined {
    return this.byRendition.get(renditionOf(url));
  }

  /** Keeps the length of response, the chunk at url fetched whole, as its rendition's last. */
  learn(url: string, response: Response): void {
    const length = Number(response.headers.get("Content-Length") ?? Number.NaN);
    if (response.status !== 200 || !Number.isFinite(length) || length <= 0) {
      return;
    }
    const rendition = renditionOf(url);
    this.byRendition.delete(rendition);
    this.byRendition.set(rendition, length);
    for (const oldest of this.byRendition.keys()) {
      if (this.byRendition.size <= renditionsKept) {
        break;
      }
      this.byRendition.delete(oldest);
    }
  }
}

/** The rendition of the chunk at url: its address up to its own name. */
function renditionOf(url: string): string {
  const { pathname } = new URL(url);
  return pathname.slice(0, pathname.lastIndexOf("/") + 1);
}

/** How a chunk is fetched in parts: the request, how a part is sent, and over how many connections. */
export interface Spread {
  readonly request: Request;
  readonly send: (part: Request) => Promise<Response>;
  readonly connections: number;
}

/**
 * Fetches request, a chunk (isSpreadable), in parts sent with send over up to connections
 * connections, and resolves with the whole as one 200 response once every part's head has come; its
 * body is the parts' bytes in order. With expectedBytes, its rendition's last chunk's length
 * (ChunkLengths), every part is asked for at once, the last to the chunk's end wherever that is, so
 * no time is spent learning its length: over a long path that wait cost more than the parts won
 * (25 Mbit/s fell to 15 at 100 ms each way, the rig, 2026-12-03). With none, the first part asked for
 * learns the length and the rest follow. The first part's answer that is not a part, a chunk not
 * made yet (425) or any other failure, is the response as it came, so the player sees what one whole
 * request would have shown it. A later part that fails before its head fails the chunk the same way:
 * its error thrown, or its answer returned in place of the chunk; one that breaks off in its body
 * fails the chunk's body. The chunk's signal aborts every part.
 */
export async function fetchSpread(spread: Spread, expectedBytes?: number): Promise<Response> {
  const { request, send, connections } = spread;
  if (
    expectedBytes === undefined ||
    expectedBytes <= firstPartBytes ||
    expectedBytes > spreadMostBytes
  ) {
    return await fetchLearning(spread);
  }
  const [firstPart, ...rest] = partsOf(0, expectedBytes, connections).map((part, index, all) =>
    index === all.length - 1 ? { from: part.from, to: Number.POSITIVE_INFINITY } : part,
  );
  if (firstPart === undefined) {
    return await fetchLearning(spread);
  }
  const [first, ...answers] = await Promise.allSettled(
    [firstPart, ...rest].map((part) => send(partOf(request, part))),
  );
  if (first?.status !== "fulfilled") {
    await cancelBodies(fulfilledOf(answers));
    throw first?.reason;
  }
  const total = totalOf(first.value, firstPart);
  if (total === undefined) {
    await cancelBodies(fulfilledOf(answers));
    return first.value.status === 416 ? await refetchWhole(spread, first.value) : first.value;
  }
  return await joined(spread, { first: first.value, total, rest, answers });
}

/** Fetches a chunk whose length is not known: its first part, which says it, then the rest in parts. */
async function fetchLearning(spread: Spread): Promise<Response> {
  const { request, send, connections } = spread;
  const firstPart = { from: 0, to: firstPartBytes - 1 };
  const first = await send(partOf(request, firstPart));
  if (first.status === 416) {
    return await refetchWhole(spread, first);
  }
  const total = totalOf(first, firstPart);
  if (total === undefined) {
    return first;
  }
  const rest = partsOf(firstPartBytes, total, total <= spreadMostBytes ? connections : 1);
  const answers = await Promise.allSettled(rest.map((part) => send(partOf(request, part))));
  return await joined(spread, { first, total, rest, answers });
}

/** Asks for the chunk whole, its first part refused as past its end: a chunk of no bytes has no part. */
async function refetchWhole({ request, send }: Spread, refusedFirst: Response): Promise<Response> {
  await cancelBodies([refusedFirst]);
  return await send(request);
}

/** The request for part of the chunk request asks for. */
function partOf(request: Request, { from, to }: Part): Request {
  const headers = new Headers(request.headers);
  headers.set(rangeHeaderName, `bytes=${String(from)}-${Number.isFinite(to) ? String(to) : ""}`);
  return new Request(request.url, { method: "GET", headers, signal: request.signal });
}

/** The responses of the answers that came. */
function fulfilledOf(answers: readonly PromiseSettledResult<Response>[]): Response[] {
  return answers.flatMap((answer) => (answer.status === "fulfilled" ? [answer.value] : []));
}

/** A chunk's parts as they were answered: its first, the whole's length it gave, and the rest asked for. */
interface Answered {
  readonly first: Response;
  readonly total: number;
  readonly rest: readonly Part[];
  readonly answers: readonly PromiseSettledResult<Response>[];
}

/**
 * The chunk as one 200 response of its parts' bodies in order, or its failure as fetchSpread
 * describes. A part asked for past the chunk's end, its expected length having been too long, is
 * refused (416) and holds nothing.
 */
async function joined({ request }: Spread, answered: Answered): Promise<Response> {
  const { first, total, rest, answers } = answered;
  const responses = fulfilledOf(answers);
  const failed = answers.find((answer) => answer.status === "rejected");
  if (failed !== undefined) {
    await cancelBodies([first, ...responses]);
    throw failed.reason;
  }
  const isPastEnd = (response: Response, index: number): boolean =>
    response.status === 416 && (rest[index]?.from ?? 0) >= total;
  const refused = responses.find((response, index) => {
    const part = rest[index];
    return part !== undefined && !isPastEnd(response, index) && totalOf(response, part) !== total;
  });
  if (refused !== undefined) {
    await cancelBodies([first, ...responses].filter((response) => response !== refused));
    if (refused.ok) {
      await cancelBodies([refused]);
      throw new Error(`a part of ${new URL(request.url).pathname} came back not as asked`);
    }
    return refused;
  }
  await cancelBodies(responses.filter(isPastEnd));
  const headers = new Headers(first.headers);
  headers.delete("Content-Range");
  headers.set("Content-Length", String(total));
  const bodies = [first, ...responses.filter((response, index) => !isPastEnd(response, index))];
  return new Response(
    new JoinedParts(
      bodies.flatMap((response) => (response.body === null ? [] : [response.body])),
      total <= spreadMostBytes,
    ).stream(),
    { status: 200, statusText: "OK", headers },
  );
}

/** Cancels each response's body, as the chunk they are parts of is not handed on. */
async function cancelBodies(responses: readonly Response[]): Promise<void> {
  await Promise.all(
    responses.flatMap((response) =>
      response.body === null ? [] : [response.body.cancel().catch(() => undefined)],
    ),
  );
}

/**
 * The whole length of the chunk response is a part of, when it is the 206 of part asked for with a
 * Content-Range saying so (bytes from-to/total, to the last byte where the chunk ends sooner), and a
 * body; undefined for any other answer.
 */
function totalOf(response: Response, part: Part): number | undefined {
  const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get("Content-Range") ?? "");
  if (response.status !== 206 || range === null || response.body === null) {
    return undefined;
  }
  const from = Number(range[1]);
  const to = Number(range[2]);
  const total = Number(range[3]);
  const isAsked = from === part.from && to === Math.min(part.to, total - 1) && to < total;
  return isAsked ? total : undefined;
}

/** The bytes from start to total split into at most count parts, each at least firstPartBytes but the last. */
function partsOf(start: number, total: number, count: number): Part[] {
  const length = total - start;
  const parts = Math.max(1, Math.min(count, Math.ceil(length / firstPartBytes)));
  const each = Math.ceil(length / parts);
  const result: Part[] = [];
  for (let from = start; from < total; from += each) {
    result.push({ from, to: Math.min(from + each, total) - 1 });
  }
  return result;
}

/** One part's body as it is read: what came and is not handed on yet, and whether it ended. */
class PartRead {
  readonly queued: Uint8Array[] = [];
  private hasEnded = false;

  constructor(readonly reader: ReadableStreamDefaultReader<Uint8Array>) {}

  /** Whether its body has ended. */
  get isDone(): boolean {
    return this.hasEnded;
  }

  /** Marks its body ended. */
  end(): void {
    this.hasEnded = true;
  }
}

/**
 * The parts' bodies as one, in order. Read ahead, each part is read as its bytes arrive, so the core
 * is granted more of each (rtcapi's credit) and every connection carries its part at once, what
 * arrives ahead of its turn held until then: a chunk held at most once over. Not read ahead, each is
 * read only in its turn, as the player reads. A part that fails fails the whole at once, and the rest
 * are cancelled; the whole cancelled cancels every part.
 */
class JoinedParts {
  private readonly parts: PartRead[];
  private current = 0;
  private failure: { readonly reason: unknown } | undefined;
  private wake: (() => void) | undefined;

  constructor(
    bodies: readonly ReadableStream<Uint8Array>[],
    private readonly isReadAhead: boolean,
  ) {
    this.parts = bodies.map((body) => new PartRead(body.getReader()));
    if (isReadAhead) {
      for (const part of this.parts) {
        void this.readAhead(part);
      }
    }
  }

  /** The parts as one stream, handed on as its reader reads. */
  stream(): ReadableStream<Uint8Array> {
    return new ReadableStream<Uint8Array>(
      {
        pull: (controller) => this.pull(controller),
        cancel: (reason) => {
          this.cancelAll(reason);
        },
      },
      { highWaterMark: 0 },
    );
  }

  /** Hands the next bytes in order on to controller, waiting for them, or ends or fails it. */
  private async pull(controller: ReadableStreamDefaultController<Uint8Array>): Promise<void> {
    for (;;) {
      if (this.failure !== undefined) {
        controller.error(this.failure.reason);
        return;
      }
      const part = this.parts[this.current];
      if (part === undefined) {
        controller.close();
        return;
      }
      const next = part.queued.shift() ?? (await this.nextOf(part));
      if (next !== undefined) {
        controller.enqueue(next);
        return;
      }
      if (part.isDone && part.queued.length === 0) {
        this.current += 1;
      }
    }
  }

  /**
   * The next bytes of part, the one in turn, with none queued: read now, when not read ahead; else
   * undefined once it has ended, failed or more has come.
   */
  private async nextOf(part: PartRead): Promise<Uint8Array | undefined> {
    if (part.isDone) {
      return undefined;
    }
    if (this.isReadAhead) {
      await new Promise<void>((resolve) => {
        this.wake = resolve;
      });
      return undefined;
    }
    try {
      const { done: isDone, value } = await part.reader.read();
      if (isDone) {
        part.end();
      }
      return value;
    } catch (problem: unknown) {
      this.fail(problem);
      return undefined;
    }
  }

  /** Reads part as its bytes arrive, queueing them for their turn. */
  private async readAhead(part: PartRead): Promise<void> {
    try {
      for (;;) {
        const { done: isDone, value } = await part.reader.read();
        if (isDone) {
          break;
        }
        part.queued.push(value);
        this.woken();
      }
      part.end();
      this.woken();
    } catch (problem: unknown) {
      this.fail(problem);
    }
  }

  /** Wakes the read waiting for more, if one is. */
  private woken(): void {
    const waiting = this.wake;
    this.wake = undefined;
    waiting?.();
  }

  /** Fails the whole with reason, the first part's failure, and cancels every part. */
  private fail(reason: unknown): void {
    this.failure ??= { reason };
    this.cancelAll(reason);
    this.woken();
  }

  /** Cancels every part's body. */
  private cancelAll(reason: unknown): void {
    for (const part of this.parts) {
      part.reader.cancel(reason).catch(() => undefined);
    }
  }
}
