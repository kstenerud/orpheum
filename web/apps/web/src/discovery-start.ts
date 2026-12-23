// SPDX-License-Identifier: MPL-2.0

/**
 * How a page served by a discovery reaches its core (webrtc-transport.md W4c; the discovery
 * protocol's §3.1–§3.3): a link, or the core this device reached before, found through
 * the discovery's client API, and a WebRTC connection through it whose offers are proven and whose
 * answers the core signed. On the core's own origin none of it runs.
 */

import { browserPage, newBrowserPeer } from "@orpheum/sdk-web";
import { browserLocalNetwork, type LocalNetwork, type LocalNetworkState } from "./local-network.ts";
import { pathChoiceOf, type PathChoice } from "./path-choice.ts";
import {
  connectThrough,
  relayCredentialsOf,
  type HeldSession,
  type KeptCore,
  type Target,
} from "@orpheum/sdk/core-target";
import { firstDirectPath, type DirectOutcome } from "@orpheum/sdk/direct-path";
import {
  handOffOfferKey,
  locate,
  pathsOf,
  type DiscoveryClient,
  type KeyPins,
  type Located,
} from "@orpheum/sdk/discovery";
import {
  linkAnswerKey,
  linkLocateHash,
  linkOfferKey,
  linkRoot,
  type Link,
} from "@orpheum/sdk/link";
import { probeIpv6 } from "@orpheum/sdk/ipv6-probe";
import { realmName, realmSignIn, type RealmTyped } from "@orpheum/sdk/realm";
import type { RtcTransport } from "@orpheum/sdk/rtc-transport";
import { holdRelayCredentials } from "@orpheum/sdk/together-voice-relay";

import { storageThatNeverThrows, type StringStorage } from "./browser-storage.ts";
import type { Membership } from "./together-storage.ts";

/**
 * How a page at a discovery's origin starts. With nothing, keyRefusedBy names the core whose client
 * origin sent the page here because that core refused the key this device remembered for it, which
 * the realm sign-in says (the owner's Fire TV, 2026-10-28).
 */
export type Start =
  | {
      readonly kind: "link";
      readonly link: Link;
      /**
       * The core the discovery must locate by the link (D776 §9): the one the link's origin names;
       * at one origin (D603), which names none, the one the page's first locate found (located).
       */
      readonly coreId: string;
      /** The fingerprint this origin pinned for coreId, "" while it pinned none (§11). */
      readonly fingerprint: string;
      /**
       * Where the origin names no core, what the page's first locate answered, so the first reach
       * spends no second use of the link; absent elsewhere, where the reach locates.
       */
      readonly located?: Located | undefined;
    }
  | { readonly kind: "remembered"; readonly core: KeptCore }
  | { readonly kind: "handoff"; readonly core: KeptCore; readonly handOff: HandOff }
  | { readonly kind: "none"; readonly keyRefusedBy?: string | undefined };

/**
 * A realm sign-in the discovery's loader handed on to the core's client origin (D308 §4): the code
 * the client origin takes its session by, once; the bootstrap token the sign-in got, which finds the
 * core's paths for five minutes; the core's fingerprint; and the realm.
 */
export interface HandOff {
  readonly code: string;
  readonly bootstrapToken: string;
  readonly fingerprint: string;
  readonly realm: string;
}

/** The fragment a loader sends a browser on to a client origin with, carrying handOff. */
export function handOffFragment(handOff: HandOff): string {
  return `#${new URLSearchParams({
    handoff: handOff.code,
    bootstrap: handOff.bootstrapToken,
    fingerprint: handOff.fingerprint,
    realm: handOff.realm,
  }).toString()}`;
}

/** The hand-off a fragment carries, or undefined for any fragment that is not one whole. */
export function readHandOffFragment(hash: string): HandOff | undefined {
  const fields = new URLSearchParams(hash.replace(/^#/u, ""));
  const code = fields.get("handoff") ?? "";
  const bootstrapToken = fields.get("bootstrap") ?? "";
  const fingerprint = fields.get("fingerprint") ?? "";
  if (code === "" || bootstrapToken === "" || fingerprint === "") {
    return undefined;
  }
  return { code, bootstrapToken, fingerprint, realm: fields.get("realm") ?? "" };
}

/**
 * Calls then once, the first time session goes from signed in to signed out: at a discovery's page a
 * person who signs out, or is signed out, starts again at the realm sign-in, not at the core's own
 * sign-in over a connection to the server they just left. Returns what stops the watch.
 */
export function whenSignedOut(
  session: {
    readonly token: () => string | undefined;
    readonly subscribe: (listener: () => void) => () => void;
  },
  then: () => void,
): () => void {
  let wasSignedIn = session.token() !== undefined;
  const stop = session.subscribe(() => {
    const isSignedIn = session.token() !== undefined;
    if (wasSignedIn && !isSignedIn) {
      stop();
      then();
    }
    wasSignedIn = isSignedIn;
  });
  return stop;
}

/** Where this device keeps the realm its person asked it to remember (D297 §5). */
const realmKey = "orpheum.discovery.realm";

/** The realm this device was asked to remember, when it was. */
export function rememberedRealm(refusable: StringStorage | undefined): string | undefined {
  return storageThatNeverThrows(refusable).getItem(realmKey) ?? undefined;
}

/** Keeps realm for this device's next sign-in, or, undefined, forgets any it kept. */
export function rememberRealm(
  refusable: StringStorage | undefined,
  realm: string | undefined,
): void {
  const storage = storageThatNeverThrows(refusable);
  if (realm === undefined) {
    storage.removeItem(realmKey);
  } else {
    storage.setItem(realmKey, realm);
  }
}

/**
 * Finds the core by a link, spending a use of it: the click that asked, never the page's loading
 * (the protocol's §3.1), unless known holds what a locate answered already. The discovery must answer
 * for known's core, the one the link's origin is (D776 §9). The target's offers are proven under the
 * link's offer key, and the answer to one proves the core's key, which pins takes on first contact and
 * holds it to after (§11, §12).
 */
export async function targetOfLink(
  client: DiscoveryClient,
  link: Link,
  known: {
    readonly coreId: string;
    readonly pins: KeyPins;
    readonly located?: Located | undefined;
  },
): Promise<Target> {
  const root = await linkRoot(link);
  const located = known.located ?? (await locate(client, await linkLocateHash(root)));
  if (located.coreId !== known.coreId || located.bootstrapToken === undefined) {
    throw new Error("the discovery answered for another server than the link's address is");
  }
  return {
    coreId: located.coreId,
    fingerprint: known.pins.of(located.coreId),
    byLink: { answerKey: await linkAnswerKey(root), pins: known.pins },
    held: { bootstrapToken: located.bootstrapToken },
    heldEndsAtMs: located.bootstrapEndsAtMs,
    key: await linkOfferKey(root),
    iceServers: located.iceServers,
    directUrls: located.directUrls,
    lanUrls: located.lanUrls,
    families: located.families,
    ipv6Probe: located.ipv6Probe,
  };
}

/**
 * The core a realm sign-in finds, and the target to reach it by: its offers proven by the person's
 * realm key, its answers checked by the identity key the core's tag proved its own (D297 §3).
 */
export async function targetOfRealm(
  client: DiscoveryClient,
  typed: RealmTyped,
): Promise<{ readonly core: KeptCore; readonly target: Target; readonly claimedAtMs: number }> {
  const found = await realmSignIn(client, typed);
  const { located } = found;
  if (located.bootstrapToken === undefined) {
    throw new Error("the discovery's answer to a realm sign-in has no bootstrap token");
  }
  return {
    core: {
      coreId: located.coreId,
      fingerprint: found.fingerprint,
      realm: realmName(typed.realm),
    },
    target: {
      coreId: located.coreId,
      fingerprint: found.fingerprint,
      held: { bootstrapToken: located.bootstrapToken },
      heldEndsAtMs: located.bootstrapEndsAtMs,
      key: found.key,
      iceServers: located.iceServers,
      directUrls: located.directUrls,
      lanUrls: located.lanUrls,
      families: located.families,
      ipv6Probe: located.ipv6Probe,
    },
    claimedAtMs: found.claimedAtMs,
  };
}

/**
 * Finds the core a hand-off names by the bootstrap token its realm sign-in got; the target's offers
 * are proven under the hand-off code's key until the code is taken (D308 §4).
 */
export async function targetOfHandOff(
  client: DiscoveryClient,
  core: KeptCore,
  handOff: HandOff,
): Promise<Target> {
  const located = await pathsOf(client, { bootstrapToken: handOff.bootstrapToken });
  if (located.coreId !== core.coreId) {
    throw new Error("the discovery answered for another server than the hand-off names");
  }
  return {
    coreId: core.coreId,
    fingerprint: core.fingerprint,
    held: { bootstrapToken: handOff.bootstrapToken },
    heldEndsAtMs: located.bootstrapEndsAtMs,
    key: await handOffOfferKey(handOff.code),
    iceServers: located.iceServers,
    directUrls: located.directUrls,
    lanUrls: located.lanUrls,
    families: located.families,
    ipv6Probe: located.ipv6Probe,
  };
}

/** What a device keeps that a holding is made of: its session's token and locator, for one core. */
export interface KeptSession {
  readonly token: () => string | undefined;
  readonly locator: () => string | undefined;
}

/**
 * What this device holds with core: its signed-in session, else its Watch Together membership as a
 * guest, which the core finds and proves offers by alike (the hub's OfferKey); undefined when it holds
 * neither, or a membership kept before memberships kept their locator.
 */
export function heldWith(
  core: KeptCore,
  session: KeptSession,
  membership: Pick<Membership, "credential" | "locator"> | undefined,
): HeldSession | undefined {
  const token = session.token();
  const locator = session.locator();
  if (token !== undefined && locator !== undefined) {
    return { core, token, locator };
  }
  return membership?.locator === undefined
    ? undefined
    : { core, token: membership.credential, locator: membership.locator };
}

/** How the core was reached: at one of its own names, or over WebRTC through the discovery. */
export type Reached =
  | { readonly kind: "direct"; readonly origin: string }
  | { readonly kind: "webrtc"; readonly transport: RtcTransport };

/**
 * The core reached, and how to reach it again (webrtc-transport.md W2c items 5 and 6): another path
 * when the one in use fails, and a better one than the one in use, when one answers now.
 */
export interface Reaching {
  readonly first: Reached;
  /**
   * How the first path was chosen, and why, for the core's log (path-choice.ts): read once the race
   * has ended, which it may do after WebRTC was taken (D414 §4).
   */
  readonly choice: PathChoice;
  readonly another: (failed: Reached) => Promise<Reached>;
  readonly better: (current: Reached) => Promise<Reached | undefined>;
  /** Tells listener when the browser's local-network permission is granted; returns its removal. */
  readonly onLocalNetworkGranted: (listener: () => void) => () => void;
  /**
   * Tells listener whether the browser waits on the person to allow the local network, which the
   * first race's request to the LAN name had it ask (W2c item 8); never told where the target has
   * no LAN name or the browser refuses it. Returns its removal.
   */
  readonly onLocalNetworkAsking: (listener: (isAsking: boolean) => void) => () => void;
}

/** Whether path is one of the target's LAN names. */
function isLanOf(target: Target, path: Reached): boolean {
  return (
    path.kind === "direct" && target.lanUrls.some((url) => new URL(url).origin === path.origin)
  );
}

/** Where path stands in the discovery's order of the target's names, WebRTC after them all. */
function rankOf(target: Target, path: Reached): number {
  const origins = target.directUrls.map((url) => new URL(url).origin);
  const index = path.kind === "direct" ? origins.indexOf(path.origin) : -1;
  return index < 0 ? origins.length : index;
}

/**
 * How reachCore reaches its core: the browser's local-network permission (the browser's own where
 * absent), whether the page needs its WebRTC connection while hidden (D482), and what connects
 * through the discovery, connectThrough where absent, a test's fake otherwise.
 */
export interface ReachWays {
  readonly localNetwork?: LocalNetwork | undefined;
  readonly isNeededHidden?: (() => boolean) | undefined;
  readonly connect?: typeof connectThrough | undefined;
}

/**
 * Reaches the target: at the first of its published names to answer, else over WebRTC through the
 * discovery (the protocol's §3.3; W2c, which races the names and then falls back), started
 * webrtcAfterMs into the race where no name has answered by then (D414 §4). Its WebRTC
 * connection, once made, serves every later move to WebRTC. The LAN name is tried as the browser's
 * local-network permission allows (W2c item 1): never once denied, and while the browser is still to
 * ask, asked once to raise the prompt, the race never waiting on it (raced); the look for a better
 * path leaves it out until the person answers. Its WebRTC connection's tries are paced while the
 * page is hidden unless isNeededHidden says it needs them (D482).
 */
export async function reachCore(
  client: DiscoveryClient,
  target: Target,
  {
    localNetwork = browserLocalNetwork(),
    isNeededHidden,
    connect = connectThrough,
  }: ReachWays = {},
): Promise<Reaching> {
  // The household's relay credentials, which a voice call that has not connected directly asks the
  // relay by (D727 §1, §2).
  holdRelayCredentials(relayCredentialsOf(client, target));
  const notLan = (urls: readonly string[]): readonly string[] =>
    urls.filter((url) => !target.lanUrls.includes(url));
  const webrtc = webrtcThrough(client, target, { isNeededHidden, connect });
  const direct = async (urls: readonly string[]): Promise<Reached | undefined> => {
    const origin = await firstDirectPath(urls, client.fetch);
    return origin === undefined ? undefined : { kind: "direct", origin };
  };
  const state = await localNetwork.state();
  const race = firstRace(client, target, state);
  const first = await firstPath(race.first, race.hasAnswered, webrtc.connect);
  if (first.kind === "direct") {
    webrtc.drop();
  }
  // Whether the page is in the house: its LAN name answered. There WebRTC finds the LAN pair, and
  // the core's public names are never better than it: through them the page is away, with no admin
  // (D300 §4; the owner's Firefox at home, 2026-10-15, moved to the public IPv6 name and lost admin).
  let isAtHome = isLanOf(target, first);
  return {
    first,
    get choice(): PathChoice {
      return race.choice(first);
    },
    another: async (failed) => {
      const others = target.directUrls.filter(
        (url) => failed.kind !== "direct" || new URL(url).origin !== failed.origin,
      );
      // A LAN name that answered and then failed says the page is in the house, where Firefox fails
      // a controlled page's requests to it: WebRTC finds the LAN pair there, and the core's public
      // names would take it out through the VPS, away from admin (D300 §4).
      if (isLanOf(target, failed)) {
        isAtHome = true;
        return await webrtc.connect().catch(async (problem: unknown) => {
          const named = await direct(others);
          if (named === undefined) {
            throw problem;
          }
          return named;
        });
      }
      return (await direct(others)) ?? (await webrtc.connect());
    },
    better: async (current) => {
      const state = await localNetwork.state();
      const isLanAllowed = state === "granted" || state === "unknown";
      const candidates = isAtHome ? target.lanUrls : target.directUrls;
      const asked = isLanAllowed ? candidates : notLan(candidates);
      const best =
        rankOf(target, current) === 0 || asked.length === 0 ? undefined : await direct(asked);
      return best !== undefined && rankOf(target, best) < rankOf(target, current)
        ? best
        : undefined;
    },
    onLocalNetworkGranted: (listener) => localNetwork.onGranted(listener),
    onLocalNetworkAsking: askingWhereTried(target, state === "denied", localNetwork),
  };
}

/**
 * The page's one WebRTC connection through the discovery to the target, made when first asked for
 * and again after one fails; drop closes one made beside the first race that a name won (D414 §4),
 * and a later move to WebRTC makes its own.
 */
function webrtcThrough(
  client: DiscoveryClient,
  target: Target,
  through: {
    readonly isNeededHidden: (() => boolean) | undefined;
    readonly connect: typeof connectThrough;
  },
): { readonly connect: () => Promise<Reached>; readonly drop: () => void } {
  let webrtc: Promise<Reached> | undefined;
  return {
    connect: () => {
      webrtc ??= through
        .connect(client, target, {
          newPeer: newBrowserPeer,
          page: browserPage(),
          isNeededHidden: through.isNeededHidden,
        })
        .then(
          (transport): Reached => ({ kind: "webrtc", transport }),
          (problem: unknown) => {
            webrtc = undefined;
            throw problem;
          },
        );
      return webrtc;
    },
    drop: () => {
      const spare = webrtc;
      webrtc = undefined;
      void spare?.then(
        (path) => {
          if (path.kind === "webrtc") {
            path.transport.close();
          }
        },
        () => undefined,
      );
    },
  };
}

/**
 * How long into the first race of the core's names WebRTC starts beside it where no name has answered
 * yet (D414 §4): RFC 8305's Connection Attempt Delay. At home the LAN name answers well inside it;
 * away, a name whose packets vanish cost its whole directPathWaitMs, 3 s, before WebRTC began.
 */
export const webrtcAfterMs = 250;

/**
 * The first path: the name the race took, or WebRTC, started webrtcAfterMs into the race where no
 * name has answered by then, and at once when the race ends with none; whichever is reached first.
 * It fails when neither is.
 */
function firstPath(
  raced: Promise<Reached | undefined>,
  hasAnswered: () => boolean,
  overWebrtc: () => Promise<Reached>,
): Promise<Reached> {
  return new Promise((resolve, reject) => {
    let isDone = false;
    let isRaceOver = false;
    let webrtcState: "notStarted" | "started" | { readonly failed: unknown } = "notStarted";
    const take = (path: Reached): void => {
      if (!isDone) {
        isDone = true;
        clearTimeout(timer);
        resolve(path);
      }
    };
    const fail = (problem: unknown): void => {
      if (!isDone) {
        isDone = true;
        reject(problem instanceof Error ? problem : new Error(String(problem)));
      }
    };
    const startWebrtc = (): void => {
      if (webrtcState !== "notStarted" || isDone) {
        return;
      }
      webrtcState = "started";
      overWebrtc().then(take, (problem: unknown) => {
        webrtcState = { failed: problem };
        if (isRaceOver) {
          fail(problem);
        }
      });
    };
    const timer = setTimeout(() => {
      if (!hasAnswered()) {
        startWebrtc();
      }
    }, webrtcAfterMs);
    void raced.then((first) => {
      isRaceOver = true;
      clearTimeout(timer);
      if (first !== undefined) {
        take(first);
      } else if (webrtcState === "notStarted") {
        startWebrtc();
      } else if (webrtcState !== "started") {
        fail(webrtcState.failed);
      }
    });
  });
}

/**
 * The first race of the target's names, as the browser's local-network permission, state, allows: the
 * name that answered, if one did, whether one has answered yet, and how the choice of the path
 * taken, first, was made and why. The target's tellRaced hears what came of each name
 * once the race is decided, and its tellIpv6Probe, when the discovery named an IPv6 probe, what
 * fetching it beside the race judged.
 */
function firstRace(
  client: DiscoveryClient,
  target: Target,
  state: LocalNetworkState,
): {
  readonly first: Promise<Reached | undefined>;
  readonly hasAnswered: () => boolean;
  readonly choice: (first: Reached) => PathChoice;
} {
  let hasAnswered = false;
  let outcomes: readonly DirectOutcome[] = [];
  if (target.ipv6Probe !== undefined) {
    // Beside the race, never waited on: what it judges is heard whenever it ends (D398 §7).
    void probeIpv6(target.ipv6Probe, client.fetch).then((judged) => {
      target.tellIpv6Probe?.(judged);
    });
  }
  const origin = firstDirectPath(raced(target, state, client.fetch), client.fetch, {
    tell: (told) => {
      outcomes = told;
      target.tellRaced?.(told);
    },
    answered: () => {
      hasAnswered = true;
    },
  });
  const choice = (first: Reached): PathChoice =>
    pathChoiceOf({
      ...target,
      raced: outcomes,
      localNetwork: state,
      userAgent: globalThis.navigator.userAgent,
      directOrigin: first.kind === "direct" ? first.origin : undefined,
    });
  return {
    first: origin.then((answering) =>
      answering === undefined ? undefined : { kind: "direct", origin: answering },
    ),
    hasAnswered: () => hasAnswered,
    choice,
  };
}

/**
 * The names the first race tries, as the browser's local-network permission allows. While the browser
 * is still to ask, the LAN name is asked once apart, which is what raises its prompt, and left out of
 * the race: Firefox holds that request until the person answers, and a race waiting on it kept the
 * page on "Connecting" with the prompt up and no word of why (the owner's staging test, 2026-10-20).
 */
function raced(
  target: Target,
  state: LocalNetworkState,
  send: typeof fetch | undefined,
): readonly string[] {
  if (state === "granted" || state === "unknown") {
    return target.directUrls;
  }
  if (state === "prompt" && target.lanUrls.length > 0) {
    firstDirectPath(target.lanUrls, send).catch(() => undefined);
  }
  return target.directUrls.filter((url) => !target.lanUrls.includes(url));
}

/**
 * Whether the browser asks for the local network, told only where the first race tried the target's
 * LAN name, which is what has it ask (W2c item 8): never where it has none, or the browser refuses it.
 */
function askingWhereTried(
  target: Target,
  isDenied: boolean,
  localNetwork: LocalNetwork,
): Reaching["onLocalNetworkAsking"] {
  return (listener) =>
    isDenied || target.lanUrls.length === 0 ? () => undefined : localNetwork.onAsking(listener);
}
