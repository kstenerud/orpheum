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

/** A part of a chunk asked for: its first byte and its last. */
interface Part {
  readonly from: number;
  readonly to: number;
}

/**
 * Fetches request, a chunk (isSpreadable), in parts sent with send over up to connections
 * connections, and resolves with the whole as one 200 response once every part's head has come; its
 * body is the parts' bytes in order. The first part asked for learns the chunk's length: an answer to
 * it that is not a part, a chunk not made yet (425) or any other failure, is the response as it came,
 * so the player sees what one whole request would have shown it. A later part that fails before its
 * head fails the chunk the same way: its error thrown, or its answer returned in place of the chunk;
 * one that breaks off in its body fails the chunk's body. The chunk's signal aborts every part.
 */
export async function fetchSpread(
  request: Request,
  send: (part: Request) => Promise<Response>,
  connections: number,
): Promise<Response> {
  const partOf = ({ from, to }: Part): Request => {
    const headers = new Headers(request.headers);
    headers.set(rangeHeaderName, `bytes=${String(from)}-${String(to)}`);
    return new Request(request.url, { method: "GET", headers, signal: request.signal });
  };
  const firstPart = { from: 0, to: firstPartBytes - 1 };
  const first = await send(partOf(firstPart));
  if (first.status === 416) {
    // A chunk of no bytes has no first part: it is asked for whole.
    await cancelBodies([first]);
    return await send(request);
  }
  const total = totalOf(first, firstPart);
  if (total === undefined) {
    return first;
  }
  const isReadAhead = total <= spreadMostBytes;
  const rest = partsOf(firstPartBytes, total, isReadAhead ? connections : 1);
  const answers = await Promise.allSettled(rest.map((part) => send(partOf(part))));
  const responses = answers.flatMap((answer) =>
    answer.status === "fulfilled" ? [answer.value] : [],
  );
  const failed = answers.find((answer) => answer.status === "rejected");
  if (failed !== undefined) {
    await cancelBodies([first, ...responses]);
    throw failed.reason;
  }
  const refused = responses.find((response, index) => {
    const part = rest[index];
    return part !== undefined && totalOf(response, part) !== total;
  });
  if (refused !== undefined) {
    await cancelBodies([first, ...responses].filter((response) => response !== refused));
    if (refused.ok) {
      await cancelBodies([refused]);
      throw new Error(`a part of ${new URL(request.url).pathname} came back not as asked`);
    }
    return refused;
  }
  const headers = new Headers(first.headers);
  headers.delete("Content-Range");
  headers.set("Content-Length", String(total));
  const bodies = [first, ...responses].flatMap((response) =>
    response.body === null ? [] : [response.body],
  );
  return new Response(new JoinedParts(bodies, isReadAhead).stream(), {
    status: 200,
    statusText: "OK",
    headers,
  });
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
