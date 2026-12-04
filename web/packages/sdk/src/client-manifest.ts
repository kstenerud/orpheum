// SPDX-License-Identifier: MPL-2.0

import { isSignedByHeldKey } from "./discovery.ts";
import { purposeMessage } from "./discovery-message.ts";
import type { KeyFollowing } from "./rekey-chain.ts";

/** What the core's signature over its client's manifest signs: proof.ClientManifestMessage. */
export function clientManifestMessage(manifest: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  return purposeMessage("client-manifest", manifest);
}

/** A signed client manifest to check: its bytes, the key it came with, and the fingerprint held. */
export interface ManifestToCheck {
  readonly publicKey: Uint8Array<ArrayBuffer>;
  readonly fingerprint: string;
  readonly manifest: Uint8Array<ArrayBuffer>;
  readonly signature: Uint8Array<ArrayBuffer>;
  /** How a key that is not the one held is followed to, when it is the core's next (D618 §4). */
  readonly follow?: KeyFollowing | undefined;
}

/**
 * Whether the manifest of the core's client is the core's own, by a key whose fingerprint the client
 * holds or follows to: a loader runs none of the client until it is (D308 §6).
 */
export async function verifyClientManifest(checked: ManifestToCheck): Promise<boolean> {
  return await isSignedByHeldKey(checked, clientManifestMessage(checked.manifest));
}
