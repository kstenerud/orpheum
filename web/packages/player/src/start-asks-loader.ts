// SPDX-License-Identifier: MPL-2.0

/**
 * hls.js's loads of a start's chunks answered from those asked ahead (start-asks.ts, D627): a load
 * of a chunk asked ahead takes the ask, its answer or what comes of it from then on, and every
 * other load, one whose ask failed among them, is its carrier's.
 */

import type {
  Fragment,
  HlsConfig,
  Loader,
  LoaderCallbacks,
  LoaderConfiguration,
  LoaderContext,
  LoaderStats,
} from "hls.js";

import { fragmentStatsOf } from "./fragment-stats.ts";
import type { LoaderClass } from "./link-shaping.ts";
import { freshStats } from "./loaded-playlists.ts";
import { absoluteOf, startAsksOf, type AskedAhead } from "./start-asks.ts";

/** A load's context, as hls.js's fragment loader gives it: with the chunk it loads. */
type ChunkContext = LoaderContext & { frag?: Fragment };

/** An ask of a chunk, as hls.js makes it of a loader. */
interface Ask {
  readonly context: ChunkContext;
  readonly config: LoaderConfiguration;
  readonly callbacks: LoaderCallbacks<LoaderContext>;
}

/** Whether a load asks for a byte range of its file, which no chunk asked ahead answers. */
function isRange(context: LoaderContext): boolean {
  return (context.rangeStart ?? 0) !== 0 || (context.rangeEnd ?? 0) !== 0;
}

/** stats as asked stands now: the ask's own times, so the link is measured by the load it was. */
function statsAsOf(asked: AskedAhead, stats: LoaderStats): void {
  /* eslint-disable no-param-reassign -- the stats hls.js reads as the load comes */
  stats.loading.start = asked.startedMs;
  stats.loading.first = asked.firstMs ?? 0;
  stats.loading.end = asked.endedMs ?? 0;
  stats.loaded = asked.loaded;
  if (asked.ended !== undefined && asked.ended !== "failed") {
    stats.loaded = asked.ended.byteLength;
    stats.total = asked.ended.byteLength;
    stats.chunkCount = 1;
  }
  /* eslint-enable no-param-reassign -- the stats end here */
}

/** A loader of hls.js's chunks by its carrier, but a chunk asked ahead, which it takes (StartAsks). */
class AskedAheadLoader implements Loader<LoaderContext> {
  context: LoaderContext | null = null;

  private readonly inner: Loader<LoaderContext>;
  private taken: AskedAhead | undefined;
  private takenStats: LoaderStats | undefined;
  private callbacks: LoaderCallbacks<LoaderContext> | undefined;

  constructor(
    config: HlsConfig,
    private readonly playlists: object,
    carrier: LoaderClass,
  ) {
    this.inner = new carrier(config);
  }

  get stats(): LoaderStats {
    return this.takenStats ?? this.inner.stats;
  }

  destroy(): void {
    this.letGo()?.stop();
    this.inner.destroy();
  }

  abort(): void {
    const { callbacks, context, stats } = this;
    const taken = this.letGo();
    if (taken === undefined) {
      this.inner.abort();
      return;
    }
    taken.stop();
    stats.aborted = true;
    if (context !== null) {
      callbacks?.onAbort?.(stats, context, null);
    }
  }

  getCacheAge(): number | null {
    return this.takenStats === undefined ? (this.inner.getCacheAge?.() ?? null) : null;
  }

  getResponseHeader(name: string): string | null {
    return this.takenStats === undefined ? (this.inner.getResponseHeader?.(name) ?? null) : null;
  }

  load(
    context: ChunkContext,
    config: LoaderConfiguration,
    callbacks: LoaderCallbacks<LoaderContext>,
  ): void {
    this.context = context;
    this.takenStats = undefined;
    // Found as each load is asked: the page's asks may come once this player is made.
    const asks = isRange(context) ? undefined : startAsksOf(this.playlists);
    const asked = asks?.take(absoluteOf(context.url));
    if (asked === undefined || asked.ended === "failed") {
      this.inner.load(context, config, callbacks);
      return;
    }
    this.take(asked, { context, config, callbacks });
  }

  /** The ask this load holds, no longer told of it; none where it holds none. */
  private letGo(): AskedAhead | undefined {
    const { taken } = this;
    this.taken = undefined;
    if (taken !== undefined) {
      taken.taker = undefined;
    }
    return taken;
  }

  /**
   * Answers ask from asked: its answer, or what comes of it from now on. The chunk's stats are the
   * ask's as it loads, so hls.js sees its bytes come and does not give it up as stuck
   * (start-read-ahead.ts met that); an ask that fails once taken is asked of the carrier.
   */
  private take(asked: AskedAhead, ask: Ask): void {
    const { context, callbacks } = ask;
    const stats = freshStats();
    statsAsOf(asked, stats);
    this.takenStats = stats;
    this.taken = asked;
    this.callbacks = callbacks;
    if (context.frag !== undefined) {
      context.frag.stats = fragmentStatsOf(stats);
    }
    const ended = (): void => {
      if (this.letGo() !== asked) {
        return;
      }
      statsAsOf(asked, stats);
      if (asked.ended === undefined || asked.ended === "failed") {
        this.takenStats = undefined;
        if (context.frag !== undefined) {
          context.frag.stats = fragmentStatsOf(this.inner.stats);
        }
        this.inner.load(context, ask.config, callbacks);
        return;
      }
      const { buffer, byteOffset, byteLength } = asked.ended;
      const data = buffer.slice(byteOffset, byteOffset + byteLength);
      callbacks.onSuccess({ url: context.url, data, code: 200 }, stats, context, null);
    };
    if (asked.ended !== undefined) {
      queueMicrotask(ended); // answered after this ask returns, as a load is
      return;
    }
    // eslint-disable-next-line no-param-reassign -- the ask tells its taker from now on
    asked.taker = {
      onProgress: () => {
        statsAsOf(asked, stats);
      },
      onEnded: ended,
    };
  }
}

/**
 * The class of loader that loads by carrier, but a chunk asked ahead by playlists, the start's own
 * (askStartAhead), which it takes; carrier itself for a start answered with no playlists.
 */
export function askedAheadLoader(playlists: object | undefined, carrier: LoaderClass): LoaderClass {
  if (playlists === undefined) {
    return carrier;
  }
  const starting = playlists;
  return class extends AskedAheadLoader {
    constructor(config: HlsConfig) {
      super(config, starting, carrier);
    }
  };
}
