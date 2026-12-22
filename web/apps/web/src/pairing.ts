// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";

import type { SignInResult } from "./accounts.ts";
import { tabStorage, type StringStorage } from "./browser-storage.ts";
import { backingOffPoller, type Poller } from "./polling.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices, type Services } from "./services.ts";
import { useResource, type Resource } from "./use-resource.ts";

/*
 * A device not signed in, activated by the code it shows (D288): what it asks the server on its own,
 * no click sending it, how its tab keeps its code across a reload, and what it shows of its pairing
 * as it looks at it again and again (usePairingShown, for code-sign-in.tsx).
 */

/** A code this device shows to be activated, and the secret by which it alone asks after it (D288). */
export type DevicePairing = components["schemas"]["PairingOutputBody"];

/** How this device's pairing stands, and the check code to show while it is checked. */
export type PairingState = components["schemas"]["PairingStateOutputBody"];

/**
 * A code for this device to show (D288 §1): the one it has while secret names a pairing no one has
 * entered, or a new one; the device it was before is resumed when it is the same person's (D221).
 */
export async function requestPairing(
  api: Api,
  pairing: {
    readonly secret: string | undefined;
    readonly previousDeviceId: number | undefined;
    /** A session token that device was issued: the proof it was this browser (the second audit's K1). */
    readonly previousDeviceProof: string | undefined;
  },
): Promise<DevicePairing> {
  const { secret, previousDeviceId, previousDeviceProof } = pairing;
  const body = {
    platform: "web",
    ...(secret === undefined ? {} : { secret }),
    ...(previousDeviceId === undefined ? {} : { previousDeviceId }),
    ...(previousDeviceProof === undefined ? {} : { previousDeviceProof }),
  } satisfies components["schemas"]["PairingRequestInputBody"];
  return dataOrThrow(await api.POST("/pairings", { body }));
}

/** How the pairing secret names stands. */
export async function pairingStateOf(api: Api, secret: string): Promise<PairingState> {
  return dataOrThrow(await api.POST("/pairings/state", { body: { secret } }));
}

/** The session a confirmed pairing made, taken once. */
export async function takePairedSession(api: Api, secret: string): Promise<SignInResult> {
  return dataOrThrow(await api.POST("/pairings/session", { body: { secret } }));
}

/** Where this tab keeps its pairing, so a reload shows the same code until it ends. */
const pairingKey = "orpheum.pairing";

/** Keeps this tab's pairing. */
export function keepPairing(storage: StringStorage, pairing: DevicePairing): void {
  storage.setItem(pairingKey, JSON.stringify(pairing));
}

/**
 * What was kept, when it is a pairing this tab wrote: its end as expiresAtMs, or as expiresAt, as a
 * tab kept it before D783 §7 named it; the older reading goes after one release.
 */
function asPairing(kept: unknown): DevicePairing | undefined {
  if (typeof kept !== "object" || kept === null || !("secret" in kept && "code" in kept)) {
    return undefined;
  }
  const { secret, code } = kept;
  const olderExpiresAtMs: unknown = "expiresAt" in kept ? kept.expiresAt : undefined;
  const expiresAtMs: unknown = "expiresAtMs" in kept ? kept.expiresAtMs : olderExpiresAtMs;
  if (typeof secret !== "string" || typeof code !== "string" || typeof expiresAtMs !== "number") {
    return undefined;
  }
  return { secret, code, expiresAtMs };
}

/** The pairing this tab keeps, while its code works; one that has expired is forgotten. */
export function readPairing(storage: StringStorage, nowMs: number): DevicePairing | undefined {
  const kept = storage.getItem(pairingKey);
  let pairing: DevicePairing | undefined;
  try {
    pairing = kept === null ? undefined : asPairing(JSON.parse(kept));
  } catch {
    pairing = undefined; // not what this tab wrote
  }
  if (pairing === undefined || pairing.expiresAtMs <= nowMs) {
    storage.removeItem(pairingKey);
    return undefined;
  }
  return pairing;
}

/** Forgets this tab's pairing: it ended, or signed the device in. */
function forgetPairing(storage: StringStorage): void {
  storage.removeItem(pairingKey);
}

/**
 * How often a device showing its code asks how its pairing stands: every 2 s, with no backing off,
 * since the person is entering it on another device now and waits for this one (D288).
 */
const pairingPolling = backingOffPoller({ firstMs: 2000, longestMs: 2000, failedMs: 3000 });

/** What the device shows: its code and how its pairing stands, or that it is signing in. */
export type PairingShown =
  | {
      readonly kind: "pairing";
      readonly pairing: DevicePairing;
      readonly state: PairingState;
      /** Whether this code replaced one that ended: refused, expired or lost to a restart. */
      readonly isRenewed: boolean;
    }
  | { readonly kind: "signingIn" };

/**
 * Looks at this device's pairing: asks for a code when it has none; signs in once the person
 * confirmed it, and asks for a new code once it ended (D288).
 */
async function lookAtPairing(
  services: Pick<Services, "api" | "session" | "navigation">,
): Promise<PairingShown> {
  const { api, session, navigation } = services;
  const storage = tabStorage();
  const ask = async (isRenewed: boolean): Promise<PairingShown> => {
    const pairing = await requestPairing(api, {
      secret: undefined,
      previousDeviceId: session.deviceId(),
      previousDeviceProof: session.deviceProof(),
    });
    keepPairing(storage, pairing);
    return { kind: "pairing", pairing, state: { state: "waiting" }, isRenewed };
  };
  const kept = readPairing(storage, Date.now());
  if (kept === undefined) {
    return await ask(false);
  }
  const state = await pairingStateOf(api, kept.secret);
  if (state.state === "activated") {
    const { token, deviceSecret, locator, user } = await takePairedSession(api, kept.secret);
    forgetPairing(storage);
    // A television signed in by code starts at home, not wherever the address last was.
    navigation.go({ screen: "home" });
    session.signIn(token, { deviceId: user.device?.id, deviceSecret, locator, user });
    return { kind: "signingIn" };
  }
  if (state.state === "ended") {
    forgetPairing(storage);
    return await ask(true);
  }
  return { kind: "pairing", pairing: kept, state, isRenewed: false };
}

/**
 * This device's pairing as it shows it, looked at every 2 s, or as poller says (a test's, by hand):
 * its code, the check code, or that it signs in.
 */
export function usePairingShown(poller: Poller | undefined): Resource<PairingShown> {
  const services = useServices();
  const [shown] = useResource("pairing", () => lookAtPairing(services), {
    poller: poller ?? pairingPolling,
    isSingleUse: true, // a pairing is this page's alone (D478)
  });
  return shown;
}
