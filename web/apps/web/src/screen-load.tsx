// SPDX-License-Identifier: MPL-2.0

/**
 * The one way a screen's code is loaded as it is first shown (later-screens.tsx), and what the page
 * says when it does not come. A screen whose module failed to load left the page black: the home page
 * of the owner's Chrome, through staging's discovery, loaded, and a film's page went black, its
 * screen's chunks answered 404 at the client origin and React's lazy loading throwing "Failed to
 * fetch dynamically imported module" past everything (2026-10-29). A tab open across a deploy, asking
 * for a chunk whose name is gone, meets the same.
 */

import {
  Component,
  createElement,
  lazy,
  Suspense,
  useState,
  type ComponentType,
  type JSX,
  type LazyExoticComponent,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";

import { copyToClipboard } from "./clipboard.ts";
import {
  loadScreenCode,
  reloadPage,
  ScreenCodeNotLoaded,
  screenNotLoadedHere,
  type PageWorker,
} from "./screen-code-load.ts";
import { CopyWhatHappened } from "./what-happened.tsx";
import { StatusNote } from "./status-note.tsx";

/** A function component's props: `object` for one of none, as lazyScreen infers them. */
type PropsOf<C extends (props: never) => ReactNode> = C extends (props: infer P) => ReactNode
  ? unknown extends P
    ? object
    : P
  : never;

/**
 * The component a screen of C's code is shown by (preloadableScreen's component), named by C, so a
 * module exporting one declares it without its props written out again.
 */
export type ScreenOf<C extends (props: never) => ReactNode> = ComponentType<PropsOf<C>>;

/** What lazyScreen gives for C's code, named by C, as ScreenOf is. */
export type LazyScreenOf<C extends (props: never) => ReactNode> = LazyExoticComponent<ScreenOf<C>>;

/** A screen whose code loads as it is first shown, by loadScreenCode. */
export function lazyScreen<P extends object>(
  screen: string,
  load: () => Promise<{ default: ComponentType<P> }>,
  retryAfterMs?: number,
): LazyExoticComponent<ComponentType<P>> {
  return lazy(async () => await loadScreenCode(screen, load, retryAfterMs));
}

/** A lazily loaded screen (lazyScreen) whose code can be loaded ahead of its first showing. */
export interface PreloadableScreen<P extends object> {
  /** The screen: once its code has loaded, shown at once, never Loading… in its place. */
  readonly component: ComponentType<P>;
  /**
   * Loads its code ahead, once; a failure is let go, the screen asking again as it is shown (by
   * loadScreenCode, which says so or reloads into a newer client: never from a load nobody asked
   * to see).
   */
  readonly preload: () => Promise<void>;
  /** Whether its code has loaded, ahead or as it was shown. */
  readonly isLoaded: () => boolean;
}

/**
 * A screen whose code loads as it is first shown, as lazyScreen's does, or ahead by preload. A lazy
 * component asked for the first time suspends even when its module is already in, so its LaterScreen
 * shows Loading… for a moment; once the code is in, this shows the screen itself, not through lazy.
 */
export function preloadableScreen<P extends object>(
  screen: string,
  load: () => Promise<{ default: ComponentType<P> }>,
  retryAfterMs?: number,
): PreloadableScreen<P> {
  let loaded: ComponentType<P> | undefined = undefined;
  let preloading: Promise<void> | undefined = undefined;
  const keep = (module: { default: ComponentType<P> }): { default: ComponentType<P> } => {
    loaded ??= module.default;
    return module;
  };
  const Lazy = lazy(async () => keep(await loadScreenCode(screen, load, retryAfterMs)));
  function Screen(props: P): JSX.Element {
    // Chosen once per showing: a screen shown through lazy stays so as its code comes, never
    // swapped for the loaded component, which React would mount afresh, its state lost.
    const [Shown] = useState<ComponentType<P>>(() => loaded ?? Lazy);
    return createElement(Shown, props);
  }
  return {
    component: Screen,
    preload: async () => {
      preloading ??= load().then(
        (module) => {
          keep(module);
        },
        () => undefined,
      );
      await preloading;
    },
    isLoaded: () => loaded !== undefined,
  };
}

/**
 * Where a lazily loaded screen is shown: Loading… while its code loads, and, when it did not load,
 * the page saying so, until resetKey (the route) changes. Any other failure goes on as it would.
 */
export function LaterScreen(props: {
  readonly resetKey: string;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <ScreenCodeBoundary resetKey={props.resetKey}>
      <Suspense fallback={<ScreenLoading />}>{props.children}</Suspense>
    </ScreenCodeBoundary>
  );
}

/**
 * Where a screen whose code did not load says so in its own place, not in its LaterScreen's: Play's,
 * so the page kept under it (D637) stays as it is, there for Back. It waits in its LaterScreen's
 * Loading…; only the note is its own.
 */
export function ScreenCodeCatch(props: {
  readonly resetKey: string;
  readonly children: ReactNode;
}): JSX.Element {
  return <ScreenCodeBoundary resetKey={props.resetKey}>{props.children}</ScreenCodeBoundary>;
}

/**
 * What shows while a screen's code loads. Marked, so a test that takes a screen's markup waits for
 * the code itself (test-app.tsx), not for a quiet spell that a busy machine's slow load outlasted.
 */
function ScreenLoading(): JSX.Element {
  const { t } = useTranslation();
  return (
    <div data-screen-loading="">
      <StatusNote told={{ kind: "loading", text: t("common.loading") }} />
    </div>
  );
}

interface BoundaryState {
  readonly failed: ScreenCodeNotLoaded | undefined;
  readonly other: Error | undefined;
  readonly resetKey: string;
}

/** Catches a screen's code that did not load; React offers this only as a class. */
class ScreenCodeBoundary extends Component<
  { readonly resetKey: string; readonly children: ReactNode },
  BoundaryState
> {
  override state: BoundaryState = {
    failed: undefined,
    other: undefined,
    resetKey: this.props.resetKey,
  };

  static getDerivedStateFromError(error: unknown): Partial<BoundaryState> {
    return error instanceof ScreenCodeNotLoaded
      ? { failed: error, other: undefined }
      : { failed: undefined, other: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(
    props: { readonly resetKey: string },
    state: BoundaryState,
  ): Partial<BoundaryState> | null {
    return props.resetKey === state.resetKey
      ? null
      : { failed: undefined, other: undefined, resetKey: props.resetKey };
  }

  override render(): ReactNode {
    if (this.state.other !== undefined) {
      // Not this boundary's to show: on to whatever handles it above, as without the boundary.
      throw this.state.other;
    }
    const { failed } = this.state;
    if (failed === undefined) {
      return this.props.children;
    }
    const { text, worker } = screenNotLoadedHere(failed);
    return <ScreenNotLoadedPage text={text} worker={worker} reload={reloadPage} />;
  }
}

/**
 * The page saying a screen could not load, with Reload and what happened to copy. Under a loader a
 * page no worker controls cannot have the core's client's files, which only the worker answers
 * (D308 §6): as with DevTools' "Bypass for network", or a reload that skipped the worker; it says so.
 */
export function ScreenNotLoadedPage(props: {
  readonly text: string;
  readonly worker: PageWorker;
  readonly reload: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const isWorkerMissing = props.worker.isUnderLoader && !props.worker.isControlled;
  return (
    <div className="screen-not-loaded">
      <StatusNote told={{ kind: "problem", text: t("screenNotLoaded.said") }} />
      {isWorkerMissing ? <p>{t("screenNotLoaded.noWorker")}</p> : null}
      <button type="button" onClick={props.reload}>
        {t("screenNotLoaded.reload")}
      </button>
      <CopyWhatHappened text={props.text} copy={copyToClipboard} />
    </div>
  );
}

/** The screens' code loading, for the files that took it from here (screen-code-load.ts). */
export {
  loadScreenCode,
  reloadPage,
  resetLazyScreensOnMount,
  resetOnEachTestMount,
  ScreenCodeNotLoaded,
  screenNotLoadedText,
  workerAnswerOf,
  type PageWorker,
} from "./screen-code-load.ts";
