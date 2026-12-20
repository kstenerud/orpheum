// SPDX-License-Identifier: MPL-2.0

/**
 * Which core a loader's page is the client origin of: under a pattern, the one its name holds; at a
 * household's own discovery's one origin, which names no core (D603), the one its link names or it
 * kept. Apart from loader-config.ts, which the shell's entry loads and which reads no link.
 */

import { readLinkFragment } from "@orpheum/sdk/discovery";

import {
  removeUnownedKeys,
  storageThatNeverThrows,
  type StringStorage,
} from "./browser-storage.ts";
import { coreIdOfOrigin, isCoreId, isOneOrigin } from "./loader-config.ts";
import { corePrefix } from "./session.ts";

/**
 * Where a client origin keeps the core it reached, with its fingerprint and realm; at one origin,
 * which names no core, its id too.
 */
export const keptCoreKey = "orpheum.loader.core";

/** The id of the core kept at this client origin, when one is and its id was kept with it. */
function keptCoreIdOf(storage: StringStorage | undefined): string | undefined {
  const text = storageThatNeverThrows(storage).getItem(keptCoreKey);
  try {
    const kept: unknown = text === null ? undefined : JSON.parse(text);
    const coreId: unknown =
      typeof kept === "object" && kept !== null ? Reflect.get(kept, "coreId") : undefined;
    return typeof coreId === "string" && isCoreId(coreId) ? coreId : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The core the page at origin is the client origin of, or undefined where it is none's and the
 * loader's own role runs. Under a pattern, the id its name holds (coreIdOfOrigin). At one origin,
 * whose name holds none, the core a link in the address names, else the one kept there; with
 * neither, the page is the loader's.
 */
export function coreIdAt(
  at: {
    readonly origin: string;
    readonly hash: string;
    readonly storage: StringStorage | undefined;
  },
  clientOrigins: string,
): string | undefined {
  if (!isOneOrigin(clientOrigins)) {
    return coreIdOfOrigin(at.origin, clientOrigins);
  }
  if (at.origin !== clientOrigins) {
    return undefined;
  }
  const linked = readLinkFragment(at.hash)?.coreId;
  return linked !== undefined && isCoreId(linked) ? linked : keptCoreIdOf(at.storage);
}

/**
 * Binds one origin to coreId: when the core kept there was another, forgets it and every credential
 * kept under its id, so no core's client reads what another's left (D308 §7). A pattern's origins
 * are bound by their names, and nothing is done for them.
 */
export function bindOneOrigin(
  storage: Storage | undefined,
  clientOrigins: string,
  coreId: string,
): void {
  const kept = keptCoreIdOf(storage);
  if (!isOneOrigin(clientOrigins) || kept === undefined || kept === coreId) {
    return;
  }
  storageThatNeverThrows(storage).removeItem(keptCoreKey);
  removeUnownedKeys(storage, (key) => !key.startsWith(corePrefix(kept)));
}

/** The core the page at origin is the client origin of (coreIdAt), the origin bound to it. */
export function boundCoreIdAt(
  at: { readonly origin: string; readonly hash: string; readonly storage: Storage | undefined },
  clientOrigins: string,
): string | undefined {
  const coreId = coreIdAt(at, clientOrigins);
  if (coreId !== undefined) {
    bindOneOrigin(at.storage, clientOrigins, coreId);
  }
  return coreId;
}
