// SPDX-License-Identifier: MPL-2.0

import type { CannotKeepUp, DeviceRole, Standing, TogetherEndReason } from "@orpheum/sdk/together";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";
import type {
  CarriesPictureChoices,
  CarriesSoundChoices,
  TellsCannotKeepUp,
  TellsPlaybackAlone,
  TellsCastState,
  TellsStanding,
} from "@orpheum/sdk/together-connection-abilities";
import type { TogetherSnapshot } from "@orpheum/sdk/together-connection-snapshot";
import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { forgetRefusedHello, reloadsForRefusedHello } from "./newer-client.ts";
import { useServices } from "./services.ts";
import {
  connectionOf,
  holdConnection,
  type ConnectionHold,
  type ConnectionOf,
  type ConnectionPart,
} from "./session-connection.ts";

export { monotonicMs } from "./session-connection.ts";

const subscribeToNothing = (): (() => void) => () => undefined;
const noSnapshot = (): undefined => undefined;

/** Whose connection it is, and what it says as it goes. */
export interface TogetherDevice {
  /** The membership's credential; undefined for no connection. */
  readonly credential: string | undefined;
  /** A signed-in host's session token, which goes in the hello too (D243 §2). */
  readonly sessionToken?: string | undefined;
  /**
   * What this reader does for its member (D120): "video" for a player, "panel" for what plays
   * nothing, a cast's remote too. The page's one connection takes the role of all its readers and
   * its voice (session-connection.ts roleOf, D759).
   */
  readonly role: DeviceRole;
  /**
   * How often it would have the device say where it is, in ms: the connection's own when not given
   * (D555 §3). The page's connection says it as often as its most demanding reader asks.
   */
  readonly stateEveryMs?: number | undefined;
}

/**
 * The page's one connection to a Watch Together session by the membership's credential, held while
 * the component shows it (session-connection.ts), and what it knows now; both undefined without a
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
  const { role, stateEveryMs } = device;
  const of = useConnectionOf(device.credential, device.sessionToken);
  const connection = useMemo(() => (of === undefined ? undefined : connectionOf(of)), [of]);
  const part = useMemo(
    () => ({ isPlayer: role !== "panel", isVoice: role === "both", stateEveryMs }),
    [role, stateEveryMs],
  );
  useHeld(of, part);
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

/** Which of the page's connections a credential and token name, through the page's services. */
export function useConnectionOf(credential: string, sessionToken: string | undefined): ConnectionOf;
export function useConnectionOf(
  credential: string | undefined,
  sessionToken: string | undefined,
): ConnectionOf | undefined;
export function useConnectionOf(
  credential: string | undefined,
  sessionToken: string | undefined,
): ConnectionOf | undefined {
  const { openTogetherSocket, onPathBack } = useServices();
  return useMemo(
    () =>
      credential === undefined
        ? undefined
        : { credential, sessionToken, openSocket: openTogetherSocket, pathBack: onPathBack },
    [credential, sessionToken, openTogetherSocket, onPathBack],
  );
}

/**
 * Holds the page's connection of, while the component shows it, for part: a change of part changes
 * what the hold says, and lets nothing go.
 */
function useHeld(of: ConnectionOf | undefined, part: ConnectionPart): void {
  const hold = useRef<ConnectionHold | undefined>(undefined);
  const partNow = useRef(part);
  useEffect(() => {
    partNow.current = part;
    hold.current?.setPart(part);
  }, [part]);
  useEffect(() => {
    if (of === undefined) {
      return undefined;
    }
    const held = holdConnection(of, partNow.current);
    hold.current = held;
    return () => {
      hold.current = undefined;
      held.release();
    };
  }, [of]);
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
