// SPDX-License-Identifier: MPL-2.0

import { createServer, type Server } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { onAFreePort } from "./free-port.ts";

const listening: Server[] = [];
afterEach(async () => {
  await Promise.all(
    listening.splice(0).map((server) => new Promise((resolve) => server.close(resolve))),
  );
});

/** Listens on port, as the core does once it is seeded; rejects as Node does where it is taken. */
function listenOn(port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      listening.push(server);
      resolve(port);
    });
  });
}

describe("onAFreePort", () => {
  it("starts again on another port when its first was taken before it listened (F51)", async () => {
    const given: number[] = [];
    const port = await onAFreePort(async (free) => {
      given.push(free);
      if (given.length === 1) {
        await listenOn(free); // another worker's server takes it in the gap
      }
      return await listenOn(free);
    });
    expect(given).toHaveLength(2);
    expect(port).toBe(given[1]);
  });

  it("gives up after its tries, and passes any other failure on at once", async () => {
    let starts = 0;
    const taken = (): Promise<never> => {
      starts++;
      return Promise.reject(new Error("the core exited (1):\nbind: address already in use"));
    };
    await expect(onAFreePort(taken, 2)).rejects.toThrow("address already in use");
    expect(starts).toBe(2);

    starts = 0;
    const broken = (): Promise<never> => {
      starts++;
      return Promise.reject(new Error("the core exited (1):\nno such config"));
    };
    await expect(onAFreePort(broken)).rejects.toThrow("no such config");
    expect(starts).toBe(1);
  });
});
