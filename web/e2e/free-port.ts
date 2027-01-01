// SPDX-License-Identifier: MPL-2.0

import { createServer } from "node:net";

/** A port on loopback the kernel says is free now: another may take it before it is listened on. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => {
        if (address === null || typeof address === "string") {
          reject(new Error("no port"));
        } else {
          resolve(address.port);
        }
      });
    });
  });
}

/** What a listener that found its port taken says: Go's bind error, and Node's EADDRINUSE. */
const portTaken = /address already in use|EADDRINUSE/u;

/**
 * Starts what listens on a port freePort found, on another each time it fails because that port was
 * taken before it listened, up to tries starts: the core is seeded between freePort and its listen,
 * and another worker's server took its port in that gap (flakes.md F51). Any other failure is its own.
 */
export async function onAFreePort<T>(start: (port: number) => Promise<T>, tries = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await start(await freePort());
    } catch (error) {
      if (attempt >= tries || !portTaken.test(String(error))) {
        throw error;
      }
    }
  }
}
