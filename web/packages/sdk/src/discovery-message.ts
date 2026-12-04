// SPDX-License-Identifier: MPL-2.0

/**
 * What heads every message the discovery protocol signs, hashes or derives a key under, its purpose
 * after it: discovery/proof's prefix, the one place the SDK writes it.
 */
export const discoveryPrefix = "orpheum-discovery-v1:";

/**
 * What a key signs under purpose over bytes: the prefix and the purpose's line, then the bytes
 * exactly (proof.ClientManifestMessage, proof.RekeyMessage).
 */
export function purposeMessage(
  purpose: string,
  bytes: Uint8Array<ArrayBuffer>,
): Uint8Array<ArrayBuffer> {
  const head = new TextEncoder().encode(`${discoveryPrefix}${purpose}\n`);
  const message = new Uint8Array(head.length + bytes.length);
  message.set(head);
  message.set(bytes, head.length);
  return message;
}
