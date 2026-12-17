// SPDX-License-Identifier: MPL-2.0

import {
  createTogetherConnection,
  type CannotKeepUp,
  type CarriesPictureChoices,
  type CarriesSoundChoices,
  type DeviceRole,
  type Standing,
  type TellsCannotKeepUp,
  type TellsPlaybackAlone,
  type TellsCastState,
  type TellsStanding,
  type TogetherConnection,
  type TogetherEndReason,
  type TogetherSnapshot,
} from "@orpheum/sdk";
import { useEffect, useMemo, useSyncExternalStore } from "react";

import { builtScriptOf } from "./app-update.ts";
import { forgetRefusedHello, reloadsForRefusedHello } from "./newer-client.ts";
import { useServices } from "./services.ts";
import { thisDeviceName } from "./device.ts";
import { pageClaims } from "./page-build.ts";
import { feedSession } from "./together-state.ts";

/**
 * The device's monotonic clock, in milliseconds: what a Watch Together player keeps time by, since
 * no clock is shared (D66), and a player measures its link by (D247 §1).
 */
export function monotonicMs(): number {
  return performance.now();
}

const subscribeToNothing = (): (() => void) => () => undefined;
const noSnapshot = (): undefined => undefined;

/** Whose connection it is, and what it says as it goes. */
export interface TogetherDevice {
  /** The membership's credential; undefined for no connection. */
  readonly credential: string | undefined;
  /** A signed-in host's session token, which goes in the hello too (D243 §2). */
  readonly sessionToken?: string | undefined;
  /** What the device does for its member (D120): "video" when not given; a cast's remote plays nothing. */
  readonly role?: DeviceRole | undefined;
  /** How often it says where it is, in ms: the connection's own when not given (D555 §3). */
  readonly stateEveryMs?: number | undefined;
}

/**
 * This device's connection to a Watch Together session as a playback device, by the membership's
 * credential, open while the component shows it, and what it knows now; both undefined without a
 * credential.
 */
export function useTogether(device: TogetherDevice): {
  readonly connection:
    | (TogetherConnection &
        TellsCannotKeepUp &
        TellsStanding &
        TellsCastState &
        CarriesSoundChoices &
        CarriesPictureChoices &
        TellsPlaybackAlone)
    | undefined;
  readonly snapshot: TogetherSnapshot | undefined;
} {
  const { openTogetherSocket, onPathBack } = useServices();
  const { credential, sessionToken, role, stateEveryMs } = device;
  const connection = useMemo(
    () =>
      credential === undefined
        ? undefined
        : createTogetherConnection({
            credential,
            // The script the page runs, under a discovery's loader too, so the core's log ties what
            // a device did to its build (a guest's AirPlay grant, VQ364, was logged with client="").
            clientScript: builtScriptOf(document),
            ...pageClaims(document),
            deviceName: thisDeviceName(),
            sessionToken,
            role,
            stateEveryMs,
            openSocket: openTogetherSocket,
            monotonicMs,
            // Shown again, its socket is checked at once: an unlocked phone's may have died unseen.
            page: document,
            // The way to the core back, it connects again at once: its media plays on meanwhile.
            pathBack: onPathBack,
            // Left, perhaps for the back/forward cache, its socket closes at once and the lead passes,
            // as closing the tab does; back from that cache, it connects again (the owner, 2026-10-29).
            leftPage: window,
          }),
    [credential, sessionToken, role, stateEveryMs, openTogetherSocket, onPathBack],
  );
  useEffect(() => {
    if (connection === undefined || credential === undefined) {
      return undefined;
    }
    // What it hears of the session is the session's, in the one store of it (together-state.ts).
    const detach = feedSession(credential, connection);
    connection.open();
    return () => {
      connection.close(); // sending nothing: leaving stops no film for anyone (D364 §15)
      detach();
    };
  }, [connection, credential]);
  const snapshot = useSyncExternalStore(
    connection?.subscribe ?? subscribeToNothing,
    connection?.snapshot ?? noSnapshot,
  );
  useReloadsForProtocolVersion(
    snapshot?.status === "connected",
    snapshot?.status === "ended" ? snapshot.endReason : undefined,
  );
  return { connection, snapshot };
}

/**
 * Reloads the page, once in the tab's one mark, as the core refuses a Watch Together connection's
 * hello for its version (endReason versionMismatch), as an out-of-date page reloads: at once where
 * nothing plays, and as its person leaves the film where one does (D675 §9; newer-client.ts
 * reloadsForRefusedHello); forgets the mark once a connection is welcomed. Where no reload mends it,
 * the end goes where every other end goes, which says why (together-session-end.ts). A hello refused
 * for a key (unknownKey) is a bug no reload mends, and reloads nothing (D675 §12).
 */
export function useReloadsForProtocolVersion(
  isConnected: boolean,
  endReason: TogetherEndReason | undefined,
): void {
  useEffect(() => {
    if (isConnected) {
      forgetRefusedHello();
    } else if (endReason === "versionMismatch") {
      reloadsForRefusedHello("the core refused its Watch Together hello for its protocol version");
    }
  }, [isConnected, endReason]);
}

/**
 * Tells the session, through connection, that even this player's lowest quality cannot keep up,
 * with both numbers, and that it keeps up again once it does or goes (D247 §8).
 */
export function useToldCannotKeepUp(
  connection: TellsCannotKeepUp | undefined,
  cannotKeepUp: CannotKeepUp | undefined,
): void {
  const linkKbps = cannotKeepUp?.linkKbps;
  const lowestKbps = cannotKeepUp?.lowestKbps;
  useEffect(() => {
    if (connection === undefined || lowestKbps === undefined) {
      return undefined;
    }
    connection.setCannotKeepUp({ linkKbps, lowestKbps });
    return () => {
      connection.setCannotKeepUp(undefined);
    };
  }, [connection, linkKbps, lowestKbps]);
}

/**
 * Tells the session, through connection, what the page waits on before its film can play, which
 * everyone's roster shows: once connected, and again at each change.
 */
export function useToldStanding(connection: TellsStanding | undefined, standing: Standing): void {
  useEffect(() => {
    connection?.setStanding(standing);
  }, [connection, standing]);
}
