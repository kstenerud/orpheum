// SPDX-License-Identifier: MPL-2.0

/**
 * How the page at a client origin starts and runs its core's client (loader-at-client-origin.tsx
 * draws it): where it starts from, what it keeps of the core, what the gate is given, the run of the
 * core's client once the gate reaches the core, and what follows its person signing out or its path
 * being refused.
 */

import { refusedClientVersions } from "@orpheum/sdk/client-floor";
import type { KeptCore } from "@orpheum/sdk/core-target";
import type { KeyFollowing, Located } from "@orpheum/sdk/discovery";
import type { Link } from "@orpheum/sdk/link";
import { reportFailure } from "@orpheum/sdk/problem";
import { coreKeyFollowing } from "@orpheum/sdk/rekey-chain";
import { noteStep } from "@orpheum/sdk/steps";
import type { FetchRequest } from "@orpheum/sdk/switchable-fetch";
import { PageNotControlled } from "@orpheum/sdk-web";
import { useRef, type JSX } from "react";
import {
  heldWith,
  readHandOffFragment,
  whenSignedOut,
  type Reaching,
  type Start,
} from "./discovery-start.ts";
import {
  storageThatNeverThrows,
  type StringStorage,
  browserStorage,
  tabStorage,
} from "./browser-storage.ts";
import { type KeptPath, keepPath } from "./kept-path.ts";
import type { ClientFilesMessage } from "./client-files.ts";
import { isFilmPlayingOn } from "./page-freezes.ts";
import type { LoaderConfig } from "./loader-config.ts";
import { keptCoreKey, linkAt } from "./loader-one-origin.ts";
import { loaderMajor, loaderMinor, type OrpheumLoader } from "./loader-interface.ts";
import {
  keyRefusedAddress,
  signedOutAddress,
  switchAddress,
  goneAddress,
} from "./loader-households.ts";
import { ClientRefused, checkedClient, mountClient } from "./loader-run-client.ts";
import { corePrefix, createSession, type Session } from "./session.ts";
import { HandOffRefused, redeemOnce } from "./loader-hand-off.ts";
import { forgetMembership, membershipText, readMembership } from "./together-storage.ts";
import type { GateParts } from "./discovery-reach.ts";

/** What the page at a client origin starts from. */
export interface AtClientOrigin {
  readonly config: LoaderConfig;
  readonly coreId: string;
  /**
   * At one origin (D603), what the discovery answered for the link the address is, which found
   * coreId (locatedByLinkAt); absent elsewhere.
   */
  readonly locatedByLink?: Located | undefined;
  readonly storage: StringStorage | undefined;
  readonly location: Pick<Location, "origin" | "hash" | "pathname" | "search" | "assign">;
  readonly history: Pick<History, "replaceState">;
  /** The origin the discovery's own page, the loader's, is at, which the household list is at. */
  readonly loaderOrigin: string;
  /** Takes the loader's page down, so the client mounts on its root. */
  readonly unmount: () => void;
  /** Tells the service worker the client's files, settling once it kept them. */
  readonly tellWorker: (message: ClientFilesMessage) => Promise<void>;
  /** Shows page in place of the client, once the loader's page is down and the client did not load. */
  readonly showFailure: (page: JSX.Element) => void;
}

/**
 * Keeps core as the one this origin reached, for the next page here: with its id, which one
 * origin's name does not hold, so the next page there finds its core by this (coreIdAt, D603).
 */
export function keepCore(storage: StringStorage | undefined, core: KeptCore): void {
  storageThatNeverThrows(storage).setItem(
    keptCoreKey,
    JSON.stringify({ coreId: core.coreId, fingerprint: core.fingerprint, realm: core.realm ?? "" }),
  );
}

/**
 * The follow of core's key as its client is checked over coreFetch: the chain asked of the discovery,
 * then of the core itself, and the fingerprint it proves kept as this origin's (D618 §4).
 */
export function followingKept(
  at: Pick<AtClientOrigin, "config" | "storage">,
  core: KeptCore,
  coreFetch: FetchRequest,
): KeyFollowing {
  return coreKeyFollowing({
    client: { clientApi: at.config.clientApi },
    coreId: core.coreId,
    coreFetch,
    onFollowed: (fingerprint) => {
      keepCore(at.storage, { ...core, fingerprint });
    },
  });
}

/** The core this origin reached before, when it did. */
function keptCore(storage: StringStorage | undefined, coreId: string): KeptCore | undefined {
  const text = storageThatNeverThrows(storage).getItem(keptCoreKey);
  try {
    const kept: unknown = text === null ? undefined : JSON.parse(text);
    if (typeof kept !== "object" || kept === null) {
      return undefined;
    }
    const fingerprint: unknown = Reflect.get(kept, "fingerprint");
    const realm: unknown = Reflect.get(kept, "realm");
    return typeof fingerprint === "string"
      ? {
          coreId,
          fingerprint,
          realm: typeof realm === "string" && realm !== "" ? realm : undefined,
        }
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * How the page starts: from a hand-off its address carries, else the link its address is, which
 * finds this origin's core (D776 §1, §9), with the key this origin pinned for it, else the core it
 * reached before, else nothing. A hand-off's fragment is cleared once read, so it stays in neither
 * the address bar nor the history.
 */
export function startAtClient(
  at: Pick<AtClientOrigin, "coreId" | "locatedByLink" | "storage" | "location" | "history">,
): Start {
  const { location } = at;
  const link = linkAt(location);
  const handOff = readHandOffFragment(location.hash);
  if (handOff !== undefined) {
    at.history.replaceState(null, "", `${location.pathname}${location.search}`);
    const core = {
      coreId: at.coreId,
      fingerprint: handOff.fingerprint,
      realm: handOff.realm === "" ? undefined : handOff.realm,
    };
    return { kind: "handoff", core, handOff };
  }
  const core = keptCore(at.storage, at.coreId);
  if (link !== undefined) {
    return {
      kind: "link",
      link,
      coreId: at.coreId,
      fingerprint: core?.fingerprint ?? "",
      located: at.locatedByLink,
    };
  }
  return core === undefined ? { kind: "none" } : { kind: "remembered", core };
}

/**
 * Goes to address at the loader's origin by a link whose referrer policy is the origin alone, under
 * the page's no-referrer: the list takes what a client origin tells it only from that origin's page
 * (D308 §8).
 */
export function goBy(address: string): void {
  const link = document.createElement("a");
  link.href = address;
  link.referrerPolicy = "origin";
  document.body.append(link);
  link.click();
}

/**
 * Whether a person signed out at this client origin goes to the discovery's sign-in: wherever the
 * discovery has one, its realms' (D297), however the core was reached, through a realm or by a link
 * alone (the owner, 2026-10-30: one place to land, "the discovery's sign-in, except where there is no
 * discovery"). A link's page knows no realm, so a page reached by one, as over the core's LAN name
 * from the owner's S23, signed out to the core's own sign-in while a page reached through a realm, as
 * the Fire TV's over WebRTC, went to the discovery's. Only at a discovery with no realms, whose page
 * has no sign-in to land on, does the core's own stay.
 */
function leavesWhenSignedOut(core: KeptCore, hasRealms: boolean): boolean {
  return hasRealms || core.realm !== undefined;
}

/**
 * Goes, by go, to the discovery's page once the session at this origin ends, signed out here or by
 * its device's removal, where leavesWhenSignedOut says its person signs in at the discovery: there
 * the household is no longer gone to and the discovery's sign-in is offered. Left here, the page
 * showed the core's own sign-in, a stranger's to a person who never met it (the owner's Fire TV,
 * 2026-10-27). Returns what stops the watch.
 */
export function leaveWhenSignedOut(
  session: Session,
  to: {
    readonly core: KeptCore;
    /** The client origin's page: whether its discovery has realms, and the loader's origin. */
    readonly at: {
      readonly config: Pick<LoaderConfig, "hasRealms">;
      readonly loaderOrigin: string;
    };
    readonly go: (address: string) => void;
  },
): () => void {
  const { core, at, go } = to;
  if (!leavesWhenSignedOut(core, at.config.hasRealms)) {
    return () => undefined;
  }
  return whenSignedOut(session, () => {
    go(signedOutAddress(at.loaderOrigin, core.coreId));
  });
}

/**
 * What a client origin does once its core refused the key this device remembered for it, as once
 * the device was removed there: forgets what the offers were proven by, the session, else the Watch
 * Together membership, as heldWith chose them, so it is offered no more; and, for a core reached
 * through a realm, goes by go to the discovery's sign-in, which says the device needs to sign in
 * again. A core reached by a link alone stays, saying so, its person needing a new link. Left as it
 * was, the page told the owner's Fire TV to change networks (2026-10-28).
 */
export function forgetRefusedKey(
  held: { readonly session: Session; readonly forgetMembership: () => void },
  to: {
    readonly core: KeptCore;
    readonly loaderOrigin: string;
    readonly go: (address: string) => void;
  },
): void {
  const { session } = held;
  if (session.token() !== undefined && session.locator() !== undefined) {
    session.signOut();
  } else {
    held.forgetMembership();
  }
  if (to.core.realm !== undefined) {
    to.go(keyRefusedAddress(to.loaderOrigin, to.core.coreId));
  }
}

/** What this client origin may hold its core's offers by, for forgetRefusedKey to forget. */
export function heldAt(
  at: Pick<AtClientOrigin, "storage" | "coreId">,
): Parameters<typeof forgetRefusedKey>[0] {
  return {
    session: createSession(at.storage, corePrefix(at.coreId)),
    forgetMembership: () => {
      forgetMembership(browserStorage(), "viewer");
    },
  };
}

/**
 * Everything this client origin holds with its core, as text that changes whenever any of it does:
 * the session's token and locator, and the Watch Together viewer's membership (GateParts.holdingOf).
 */
export function holdingAt(session: Session, membership: () => string | null): string {
  return JSON.stringify([session.token() ?? "", session.locator() ?? "", membership() ?? ""]);
}

/** The loader's interface over a kept path, for the client to take. */
export function loaderOver(
  at: AtClientOrigin,
  reached: {
    readonly core: KeptCore;
    readonly session: Session;
    readonly kept: KeptPath;
    readonly reaching: Reaching;
    /** Takes the client's word on what its page needs while hidden (D482). */
    readonly setNeededHidden: (isNeeded: () => boolean) => void;
    /** The first read the core's start answered, its text, handed on unread (D723 §2). */
    readonly firstRead?: string | undefined;
  },
): OrpheumLoader {
  const { core, session, kept, reaching, setNeededHidden, firstRead } = reached;
  return {
    firstRead,
    major: loaderMajor,
    minor: loaderMinor,
    core,
    fetch: kept.fetch,
    openTogetherSocket: kept.openTogetherSocket,
    onPathMove: kept.onPathMove,
    pathInUse: kept.pathInUse,
    directOriginInUse: kept.directOriginInUse,
    mediaCarrierOf: kept.mediaCarrierOf,
    routeInUse: kept.routeInUse,
    onPathBack: kept.onPathBack,
    onLocalNetworkAsking: reaching.onLocalNetworkAsking,
    willLeaveWhenSignedOut: leavesWhenSignedOut(core, at.config.hasRealms),
    session,
    setMediaCredentials: kept.setMediaCredentials,
    setNeededHidden,
    switchHousehold: () => {
      goBy(
        switchAddress(at.loaderOrigin, {
          coreId: core.coreId,
          fingerprint: core.fingerprint,
          realm: core.realm ?? "",
          name: "",
        }),
      );
    },
  };
}

/**
 * Whether problem, which ended the page's reach of its core or its run of the core's client, is the
 * path's loss, which the page waits out on a new connection (GateParts.isPathLost; §28; the owner's
 * train, 2026-11-13): anything but a refusal, which a new connection would not change. The client's
 * own (ClientRefused: an unsigned manifest, a changed page, a refused version, the core refusing
 * the loader) is the loader's security check, or the core's word, not the network's; so is a refused hand-off, and a page no worker controls.
 */
export function isLoaderPathLost(problem: unknown): boolean {
  return !(
    problem instanceof ClientRefused ||
    problem instanceof HandOffRefused ||
    problem instanceof PageNotControlled
  );
}

/** The tab's key for the reload it made because no service worker controlled its page. */
const reloadedUncontrolledKey = "orpheum.loader.reloadedUncontrolled";

/** What reloadOnceWhenUncontrolled needs of the page. */
export interface UncontrolledParts {
  /** This tab's storage, which says whether it reloaded for this before. */
  readonly tab: StringStorage;
  /** Tells the core's log what happened; a failure to tell it is the reload's to drop. */
  readonly tell: (text: string) => Promise<void>;
  readonly reload: () => void;
}

/**
 * Reloads the page, once in a tab, when no service worker controlled it after it found its core
 * (PageNotControlled), having told the core's log: its media would go past the worker to the client
 * origin, which serves none, and every poster 404 there. Chrome can commit a page reloaded as an
 * updated worker activates under the worker before and then stop that one (idiosyncrasies.md); a
 * fresh load is controlled. A second time in the tab it does not, and the failure shows. Whether it
 * reloads; a page whose media is carried clears the tab's mark (markControlled), so a later time
 * reloads again.
 */
export async function reloadOnceWhenUncontrolled(
  cause: unknown,
  parts: UncontrolledParts,
): Promise<boolean> {
  if (!(cause instanceof PageNotControlled)) {
    return false;
  }
  const isReloadedBefore = parts.tab.getItem(reloadedUncontrolledKey) !== null;
  noteStep(isReloadedBefore ? "not controlled again: not reloading" : "reloading the page once");
  await parts
    .tell(
      `${cause.message}; ${isReloadedBefore ? "reloaded for it before in this tab, so not again" : "reloading the page once"}`,
    )
    .catch(() => undefined);
  if (isReloadedBefore) {
    return false;
  }
  parts.tab.setItem(reloadedUncontrolledKey, "1");
  parts.reload();
  return true;
}

/** Clears the tab's mark of a reload for an uncontrolled page, once a worker carries its media. */
export function markControlled(tab: StringStorage): void {
  tab.removeItem(reloadedUncontrolledKey);
}

/**
 * What the gate reads of what this client origin holds with its core, its session read afresh by
 * sessionOfCore each time: the session or membership offers are proven by, and all of it as text.
 */
function holdingsOf(sessionOfCore: () => Session): Pick<GateParts, "sessionOf" | "holdingOf"> {
  return {
    sessionOf: (core) =>
      heldWith(core, sessionOfCore(), readMembership(browserStorage(), "viewer")),
    holdingOf: () => holdingAt(sessionOfCore(), () => membershipText(browserStorage(), "viewer")),
  };
}

/**
 * Whether the page needs its WebRTC connection while hidden (D482): a film playing in it, until the
 * client says more by setNeededHidden (OrpheumLoader.setNeededHidden).
 */
function useNeededHidden(): {
  readonly isNeededHidden: () => boolean;
  readonly setNeededHidden: (isNeeded: () => boolean) => void;
} {
  const neededHiddenRef = useRef<() => boolean>(() => isFilmPlayingOn(document));
  return {
    isNeededHidden: () => neededHiddenRef.current(),
    setNeededHidden: (isNeeded) => {
      neededHiddenRef.current = isNeeded;
    },
  };
}

/**
 * Says the core's client did not load, by the address of its script that did not, to the core's log;
 * and whether a worker controls the page, with the browser, for the page saying so.
 */
export function clientNotLoaded(address: string): {
  readonly isControlled: boolean;
  readonly userAgent: string;
} {
  reportFailure(new Error(`the server's client did not load: ${address}`));
  return {
    isControlled: navigator.serviceWorker.controller !== null,
    userAgent: navigator.userAgent,
  };
}

/** What the page shows as the core's client fails to load or run, or its path is refused. */
export interface ClientOriginShows {
  /** Says the core's client did not load, by the address of its script that did not. */
  readonly clientFailed: (coreId: string, address: string) => void;
  /** Shows, once the path is refused, that the device must sign in again (showWhenPathRefused). */
  readonly whenPathRefused: (kept: KeptPath, core: KeptCore) => void;
  /** Ends a run that failed for cause (failedToRun). */
  readonly failed: (
    cause: unknown,
    over: {
      readonly at: AtClientOrigin;
      readonly kept: KeptPath;
      readonly session: Session;
    },
  ) => Promise<void>;
}

/** What the run of the core's client is given besides the page's start: its session, its hand-off. */
interface ClientRunWays {
  readonly sessionOfCore: () => Session;
  readonly takeHandOff: ((send: FetchRequest, session: Session) => Promise<void>) | undefined;
  readonly setNeededHidden: (isNeeded: () => boolean) => void;
  readonly shows: ClientOriginShows;
  /** The link the page started from, which proves the core's key where none is pinned (D776 §10). */
  readonly byLink: Link | undefined;
}

/**
 * Once the gate reaches core: the hand-off taken, the core kept, the path carried, and the core's
 * client checked and mounted in place of the loader's page, told its loader over the kept path; a
 * failure on the way ends the run as shows.failed says. A core reached directly by a link, with no
 * key pinned, is kept only once its key is proven by the link, and with that key (D776 §10, §11).
 */
async function runClient(
  at: AtClientOrigin,
  reached: { readonly core: KeptCore; readonly reaching: Reaching },
  ways: ClientRunWays,
): Promise<void> {
  const { core, reaching } = reached;
  const session = ways.sessionOfCore();
  const kept = keepPath(reaching, session);
  try {
    await ways.takeHandOff?.(kept.fetch, session);
    if (core.fingerprint !== "") {
      keepCore(at.storage, core);
    }
    await kept.carried;
    markControlled(tabStorage());
    const checked = await checkedClient({
      send: kept.fetch,
      fingerprint: core.fingerprint,
      byLink: ways.byLink === undefined ? undefined : { link: ways.byLink, coreId: core.coreId },
      follow: followingKept(at, core, kept.fetch),
      token: session.token,
      location: at.location,
      refusedVersions: () => refusedClientVersions({ clientApi: at.config.clientApi }),
      inertPage: document,
      mount: (loader, parts) => {
        mountClient(document, {
          loader,
          parts,
          onFailed: (address) => {
            ways.shows.clientFailed(core.coreId, address);
          },
        });
      },
      tellWorker: at.tellWorker,
    });
    const proven = { ...core, fingerprint: checked.fingerprint };
    keepCore(at.storage, proven);
    at.unmount();
    leaveWhenSignedOut(session, { core: proven, at, go: goBy });
    ways.shows.whenPathRefused(kept, proven);
    checked.run(
      loaderOver(at, {
        core: proven,
        session,
        kept,
        reaching,
        setNeededHidden: ways.setNeededHidden,
        firstRead: checked.firstRead,
      }),
    );
  } catch (cause: unknown) {
    await ways.shows.failed(cause, { at, kept, session });
  }
}

/**
 * What the gate at a client origin is given (GateParts): this origin's core and what it holds with
 * it, where a forgotten or refused core goes, and, once the core is reached, the run of its client
 * (runClient), told by shows what to show as it fails.
 */
export function useClientOriginParts(
  at: AtClientOrigin,
  start: Start,
  shows: ClientOriginShows,
): GateParts {
  const sessionOfCore = (): Session => createSession(at.storage, corePrefix(at.coreId));
  const takeHandOff = start.kind === "handoff" ? redeemOnce(start.handOff.code) : undefined;
  const { isNeededHidden, setNeededHidden } = useNeededHidden();
  return {
    client: { clientApi: at.config.clientApi },
    hasRealms: false,
    realmStorage: undefined,
    isPathLost: isLoaderPathLost,
    reachWays: { isNeededHidden },
    ...holdingsOf(sessionOfCore),
    forgetCore: () => {
      storageThatNeverThrows(at.storage).removeItem(keptCoreKey);
    },
    onKeyRefused: (core) => {
      forgetRefusedKey(heldAt(at), { core, loaderOrigin: at.loaderOrigin, go: goBy });
    },
    onGone: () => {
      storageThatNeverThrows(at.storage).removeItem(keptCoreKey);
      goBy(goneAddress(at.loaderOrigin, at.coreId));
    },
    onConnected: async (core: KeptCore, reaching: Reaching) => {
      await runClient(
        at,
        { core, reaching },
        {
          sessionOfCore,
          takeHandOff,
          setNeededHidden,
          shows,
          byLink: start.kind === "link" ? start.link : undefined,
        },
      );
    },
  };
}
