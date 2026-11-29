// SPDX-License-Identifier: MPL-2.0

/**
 * A development discovery for the browser tests that reach the core through one
 * (through-discovery.spec.ts, through-discovery-realm.spec.ts, cross-release.spec.ts): started, the
 * core connected to it and claimed in its operator's place, the owner's API beside, and a person
 * invited through it.
 */

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, type APIRequestContext, type Page } from "@playwright/test";

import { serverUrl } from "./pages.ts";
import { owner, servingWebClient } from "./server.ts";

/** A development discovery: its process, the address the core calls, and where the loader is. */
export interface Discovery {
  readonly process: ChildProcess;
  readonly address: string;
  /** The loader's own origin, localhost on the discovery's port (D308). */
  readonly loaderOrigin: string;
  /** A core's client origin, <coreId>.localhost on the discovery's port. */
  readonly clientOriginOf: (coreId: string) => string;
}

/** How a discovery is started: a paid discovery's realm, and the built web client its loader is. */
export interface DiscoveryOptions {
  readonly realm?: string;
  /** A built web client's folder, served as the loader in place of the binary's own. */
  readonly webClient?: string | undefined;
}

/**
 * Starts `orpheum dev discovery` on a free loopback port, a paid discovery's realm when one is named,
 * its loader the web client named when one is, and is it.
 */
export async function startDiscovery({
  realm,
  webClient,
}: DiscoveryOptions = {}): Promise<Discovery> {
  const binary = process.env["ORPHEUM_TEST_BINARY"];
  if (binary === undefined) {
    throw new Error("ORPHEUM_TEST_BINARY names no binary");
  }
  const state = mkdtempSync(path.join(tmpdir(), "orpheum-discovery-"));
  const realmFlags = realm === undefined ? [] : ["--realm", realm];
  const started = spawn(
    binary,
    ["dev", "discovery", "--listen", "127.0.0.1:0", "--state", state, ...realmFlags],
    {
      stdio: ["ignore", "pipe", "pipe"],
      env: servingWebClient(webClient),
    },
  );
  let output = "";
  started.stderr.on("data", (chunk: Buffer) => {
    output += chunk.toString();
  });
  const address = await new Promise<string>((resolve, reject) => {
    started.stdout.on("data", (chunk: Buffer) => {
      const served = /serving the discovery at (\S+)/u.exec(chunk.toString());
      if (served?.[1] !== undefined) {
        resolve(served[1]);
      }
    });
    started.once("exit", (code) => {
      reject(new Error(`the discovery exited (${String(code)}):\n${output}`));
    });
  });
  const port = new URL(address).port;
  return {
    process: started,
    address,
    loaderOrigin: `http://localhost:${port}`,
    clientOriginOf: (coreId) => `http://${coreId}.localhost:${port}`,
  };
}

/** The owner's session token, signed in over the core's own API. */
export async function ownersToken(api: APIRequestContext): Promise<string> {
  const answer = await api.post(`${serverUrl()}/api/v1/session`, {
    data: {
      name: owner.name,
      password: owner.password,
      device: { name: "Discovery test", platform: "web" },
    },
  });
  expect(answer.ok(), `the sign-in: ${String(answer.status())} ${await answer.text()}`).toBe(true);
  const token = await answerField(answer, "token");
  if (typeof token !== "string") {
    throw new Error("the sign-in gave no token");
  }
  return token;
}

/** A field of a JSON answer, or of a JSON value. */
export function fieldOf(value: unknown, name: string): unknown {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const field: unknown = Reflect.get(value, name);
  return field;
}

/** A field of a JSON answer. */
export async function answerField(
  answer: Awaited<ReturnType<APIRequestContext["get"]>>,
  name: string,
): Promise<unknown> {
  return fieldOf(await answer.json(), name);
}

/** The headers a signed-in call carries. */
export function signedIn(token: string): Record<string, string> {
  return Object.fromEntries([["Authorization", `Bearer ${token}`]]);
}

/** Connects the core to the discovery as its admin does, and claims it in the operator's place. */
/** The setting for how often a pending core asks whether it is claimed, as the core names it. */
const pendingCheckSetting = "discoveryPendingCheckEverySeconds";

export async function connectAndClaim(
  api: APIRequestContext,
  token: string,
  discovery: string,
): Promise<void> {
  // A pending core asks whether it is claimed every so often, 2 s on a new server; here each second,
  // as a claim waited its whole interval out (the browser timings, 2026-10-20).
  const quicker = await api.put(`${serverUrl()}/api/v1/config`, {
    headers: signedIn(token),
    data: { valuesByKey: { [pendingCheckSetting]: 1 } },
  });
  expect(quicker.ok(), `the setting: ${String(quicker.status())} ${await quicker.text()}`).toBe(
    true,
  );
  // The core is given the discovery's issuer, its own address, the identity it shows, which the
  // admin compares with its operator's, and the owner's password, and trusts the root chain and the
  // address document it serves there (D393 §4).
  const identified = await api.post(`${serverUrl()}/api/v1/system/discovery/identify`, {
    headers: signedIn(token),
    data: { issuer: discovery },
  });
  expect(
    identified.ok(),
    `identify: ${String(identified.status())} ${await identified.text()}`,
  ).toBe(true);
  const connected = await api.post(`${serverUrl()}/api/v1/system/discovery`, {
    headers: signedIn(token),
    data: {
      issuer: discovery,
      identity: await answerField(identified, "identity"),
      password: owner.password,
    },
  });
  expect(connected.ok()).toBe(true);
  const claimed = await api.post(`${discovery}/dev/claim`, {
    data: { code: await answerField(connected, "claimCode") },
  });
  expect(claimed.status()).toBe(204);
  await expect
    .poll(
      async () =>
        await answerField(
          await api.get(`${serverUrl()}/api/v1/system/discovery`, { headers: signedIn(token) }),
          "state",
        ),
      { timeout: 60_000 },
    )
    .toBe("claimed");
}

/** A link's locate hash, as the client makes it (discovery/link.LocateHash). */
function locateHash(secret: string): string {
  return createHash("sha256").update(`orpheum-locate${secret}`).digest("base64url");
}

/**
 * An invitation as a person is sent it, in the discovery's form: at the core's own client origin
 * (D308), by the core's id and fingerprint. Returned once the discovery finds the core by it, online
 * on its signalling connection.
 */
export async function invitationThrough(
  api: APIRequestContext,
  token: string,
  discovery: Discovery,
): Promise<string> {
  const invited = await api.post(`${serverUrl()}/api/v1/invitations`, {
    headers: signedIn(token),
    data: { role: "admin", adminNote: "through the discovery" },
  });
  expect(invited.status()).toBe(201);
  const secret = fieldOf(await answerField(invited, "link"), "secret");
  const core: unknown = await (await api.get(`${discovery.address}/dev/core`)).json();
  const coreId = fieldOf(core, "coreId");
  const fingerprint = fieldOf(core, "fingerprint");
  if (typeof secret !== "string" || typeof coreId !== "string" || typeof fingerprint !== "string") {
    throw new Error("the invitation or the discovery's core is not as made");
  }
  await awaitLocatable(api, discovery.address, secret);
  return `${discovery.clientOriginOf(coreId)}/register#${coreId}.${secret}.${fingerprint}`;
}

/** Waits until the discovery finds the core, online, by the link whose secret is secret. */
export async function awaitLocatable(
  api: APIRequestContext,
  discovery: string,
  secret: string,
): Promise<void> {
  await expect
    .poll(
      async () =>
        await answerField(
          await api.post(`${discovery}/client/v1/locate`, {
            headers: { "Orpheum-Discovery-Protocol": "1.0" },
            data: { hash: locateHash(secret) },
          }),
          "state",
        ),
      { timeout: 60_000 },
    )
    .toBe("online");
}

/** Registers as a person through the invitation the page was opened on, and opens the films. */
export async function registerAndOpenFilms(page: Page, name: string): Promise<void> {
  await page.getByLabel("Your name").fill(name);
  await page.getByLabel("Password", { exact: true }).fill("guest-password");
  await page.getByRole("button", { name: "Set password and sign in" }).click();
  await page.getByRole("link", { name: "Films", exact: true }).click();
}
