// SPDX-License-Identifier: MPL-2.0

/**
 * A way into a core this device reached before, through its discovery (the discovery protocol's
 * §3.2–§3.3): the core's paths, found by the device's locator, and a WebRTC connection through the
 * discovery whose offers are proven under the device's session and whose answers the core signed.
 * Shared by the web client and the lab's cast receiver, which reaches its sender's core alike (the
 * 11-05 batch's item 10).
 */

import {
  discoverySignaller,
  guestGrantOfferKey,
  pathsOf,
  sessionOfferKey,
  type ByLink,
  type DiscoveryClient,
  type Families,
  type Held,
  type Proving,
} from "./discovery.ts";
import type { DirectOutcome } from "./direct-path.ts";
import type { HasIpv6 } from "./discovery-dead-end.ts";
import type { KeyFollowing } from "./discovery.ts";
import { connectRtc, type Signaller } from "./rtc-connect.ts";
import { RelayCredentials } from "./rtc-relay-credentials.ts";
import type { RtcTransport } from "./rtc-transport.ts";
import type { IceServer, NewPeer } from "./rtc-types.ts";
import type { ShownPage } from "./shown-page.ts";

/**
 * The core this device last reached at this discovery: its id, its identity key's fingerprint, and
 * the realm its person signed in to it by, when they did, which the page shows (D297 §5).
 */
export interface KeptCore {
  readonly coreId: string;
  readonly fingerprint: string;
  readonly realm?: string | undefined;
}

/** A way into the core: its id, the fingerprint held for it, what the device holds, and its key. */
export interface Target {
  readonly coreId: string;
  readonly fingerprint: string;
  readonly held: Held;
  readonly key: Uint8Array<ArrayBuffer>;
  readonly iceServers: IceServer[];
  /** The core's published names, tried before WebRTC (W2c). */
  readonly directUrls: readonly string[];
  /** Those of directUrls that are the core's LAN names. */
  readonly lanUrls: readonly string[];
  /**
   * The core's public names by family, and the family the discovery saw the page from, which a dead
   * end's cause is judged by (D398 §1); absent, the cause is unknown.
   */
  readonly families?: Families | undefined;
  /**
   * Told what came of each of the target's names once the first race is decided, before WebRTC is
   * tried: a dead end's cause is judged by it (D398 §1).
   */
  readonly tellRaced?: ((raced: readonly DirectOutcome[]) => void) | undefined;
  /**
   * The discovery's IPv6 probe name, which the first race fetches beside the target's names, never
   * waiting on it, when the discovery gave one (D398 §7); tellIpv6Probe hears what it judged.
   */
  readonly ipv6Probe?: string | undefined;
  readonly tellIpv6Probe?: ((judged: HasIpv6) => void) | undefined;
  /**
   * What the device holds by the time a later offer is made, when it holds more than the target
   * began with: the session or membership a link's person gained (DiscoverySignalling.latest).
   */
  readonly latest?: (() => Promise<Proving | undefined>) | undefined;
  /**
   * What the device holds now, asked once the core refuses a later offer's proof, which is then sent
   * once more under it (DiscoverySignalling.fallback).
   */
  readonly fallback?: (() => Promise<Proving | undefined>) | undefined;
  /** How an answer by a key not the one held is followed to (DiscoverySignalling.follow, D618 §4). */
  readonly follow?: KeyFollowing | undefined;
  /**
   * Where the target is a link's: what the answer to its offer proves the core's key by, in place of
   * a fingerprint the link no longer carries (DiscoverySignalling.byLink, D776 §4).
   */
  readonly byLink?: ByLink | undefined;
  /**
   * When held, a bootstrap token, ends, as the discovery said, on the client's monotonic clock
   * (Located.bootstrapEndsAtMs; DiscoverySignalling.heldEndsAtMs, D806).
   */
  readonly heldEndsAtMs?: number | undefined;
}

/**
 * What a device holds with a core it reached before: a signed-in session's token, or a Watch Together
 * guest's membership credential, which the core proves offers under alike, with the locator the
 * discovery finds the core by for it.
 */
export interface HeldSession {
  readonly core: KeptCore;
  readonly token: string;
  readonly locator: string;
}

/** A proving by a locator the device holds, which the discovery finds its core by. */
type ProvingByLocator = Proving & { readonly held: { readonly locator: string } };

/** What an offer made with held is sent and proven with: its locator, under its token's key. */
export async function provingOf(held: HeldSession): Promise<ProvingByLocator> {
  return { held: { locator: held.locator }, key: await sessionOfferKey(held.token) };
}

/**
 * The core the discovery finds by the locator the offers are proven under, as the device knows it:
 * core is the one it reached, or its sender did; the discovery answering for another is refused.
 */
async function targetAt(
  client: DiscoveryClient,
  core: KeptCore,
  proving: ProvingByLocator,
): Promise<Target> {
  const located = await pathsOf(client, { locator: proving.held.locator });
  if (located.coreId !== core.coreId) {
    throw new Error("the discovery answered for another server than this device reached");
  }
  return {
    coreId: core.coreId,
    fingerprint: core.fingerprint,
    ...proving,
    iceServers: located.iceServers,
    directUrls: located.directUrls,
    lanUrls: located.lanUrls,
    families: located.families,
    ipv6Probe: located.ipv6Probe,
  };
}

/** Finds the remembered core by this device's locator; its offers are proven under its session. */
export async function targetOfSession(client: DiscoveryClient, held: HeldSession): Promise<Target> {
  return await targetAt(client, held.core, await provingOf(held));
}

/**
 * What a Google Cast device holds that its sender handed it, before it has a session (D465 §2): the
 * sender's core, a grant for one cast, and the sender's locator, which the discovery finds the core by.
 */
export interface HeldGuestGrant {
  readonly core: KeptCore;
  readonly grant: string;
  readonly senderLocator: string;
}

/**
 * Finds the sender's core by the sender's locator. The offers are proven under the grant
 * (proof.GuestGrantOfferKey), which the core takes under that locator only while the grant waits;
 * once traded() gives the session the trade made, each later offer is proven under it, as a
 * connection lost and made again must be (google-cast.md §2, step 2; the owner, 2026-11-12).
 */
export async function targetOfGuestGrant(
  client: DiscoveryClient,
  held: HeldGuestGrant,
  traded: () => HeldSession | undefined,
): Promise<Target> {
  const byGrant: ProvingByLocator = {
    held: { locator: held.senderLocator },
    key: await guestGrantOfferKey(held.grant),
  };
  const bySession = async (): Promise<Proving | undefined> => {
    const session = traded();
    return session === undefined ? undefined : await provingOf(session);
  };
  return {
    ...(await targetAt(client, held.core, byGrant)),
    latest: bySession,
    fallback: bySession,
  };
}

/**
 * The signaller of the target's offers through the discovery: each proven by what the device holds
 * by then (latest), sent once more under what it holds now when the core refuses it (fallback), and
 * its answer checked.
 */
export function signallerOf(client: DiscoveryClient, target: Target): Signaller {
  return discoverySignaller({
    clientApi: client.clientApi,
    coreId: target.coreId,
    fingerprint: target.fingerprint,
    held: target.held,
    key: target.key,
    latest: target.latest,
    fallback: target.fallback,
    follow: target.follow,
    byLink: target.byLink,
    heldEndsAtMs: target.heldEndsAtMs,
    fetch: client.fetch,
    nowMs: client.nowMs,
  });
}

/**
 * Connects to the target through the discovery, its offers proven and its answers checked; its
 * tries paced while the page is hidden unless isNeededHidden says otherwise (connectRtc, D482), and
 * its relay credentials fetched again from the discovery where an attempt finds them stale (D564 §3).
 */
export function connectThrough(
  client: DiscoveryClient,
  target: Target,
  { newPeer, page, isNeededHidden, connect = connectRtc }: ThroughOptions,
): Promise<RtcTransport> {
  return connect(
    signallerOf(client, target),
    { iceServers: target.iceServers },
    { newPeer, page, isNeededHidden, iceServersAgain: () => iceServersOf(client, target) },
  );
}

/**
 * The relay credentials the device holds for the target's household, fetched again from the
 * discovery once stale (D564 §3): a voice call that has not connected directly asks the relay by
 * them (D727 §1, §2).
 */
export function relayCredentialsOf(client: DiscoveryClient, target: Target): RelayCredentials {
  return new RelayCredentials({ iceServers: target.iceServers }, () =>
    iceServersOf(client, target),
  );
}

/**
 * The target's ICE servers as the discovery names them now, by what the device holds by then
 * (latest, where it holds more than the target began with), which a connection's attempt asking a
 * relay fetches once those held are stale (D564 §3); the discovery answering for another core is
 * refused.
 */
async function iceServersOf(client: DiscoveryClient, target: Target): Promise<IceServer[]> {
  const held = (await target.latest?.())?.held ?? target.held;
  const located = await pathsOf(client, held);
  if (located.coreId !== target.coreId) {
    throw new Error("the discovery answered for another server than this device reached");
  }
  return located.iceServers;
}

/**
 * How connectThrough connects: its tries paced while the page is hidden unless isNeededHidden says
 * it needs its connection (D482), made by connect, connectRtc where absent, a test's fake otherwise.
 */
export interface ThroughOptions {
  /** Makes each peer connection (connectRtc): @orpheum/sdk-web's newBrowserPeer in a browser. */
  readonly newPeer: NewPeer;
  /** The page whose showing the connection's tries follow (connectRtc); absent, nothing paces. */
  readonly page?: ShownPage | undefined;
  readonly isNeededHidden?: (() => boolean) | undefined;
  readonly connect?: typeof connectRtc | undefined;
}
