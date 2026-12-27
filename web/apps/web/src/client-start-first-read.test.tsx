// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { afterAll, expect, it, vi } from "vitest";

import { startTheClient } from "./client-start.ts";
import {
  loaderMajor,
  loaderMinor,
  loaderProperty,
  type OrpheumLoader,
} from "./loader-interface.ts";
import type { Services } from "./services.ts";
import { createSession } from "./session.ts";

afterAll(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(window, loaderProperty);
});

/** An admin with the shell's parts, as GET /me?shell=true answers (D476). */
const admin = {
  id: 1,
  name: "owner",
  role: "admin",
  isAdmin: true,
  rights: ["browse", "signOut", "administer"],
  canHostWatchTogether: false,
  canManageAccount: true,
  hasNoLibrary: false,
  shell: {
    clientSettings: {
      screenRefreshFirstWaitSeconds: 2,
      screenRefreshLongestWaitSeconds: 30,
      screenRefreshFailedWaitSeconds: 5,
      interestSaidEverySeconds: 15,
      shouldShowDeveloperPages: false,
      readyAheadOfNextChunkPercent: 150,
    },
    libraries: [{ id: 1, name: "Films", kind: "film" }],
    attentionCount: 0,
    update: { isAvailable: false },
  },
};

it("hands the app the first read its loader carries for the signed-in session, so it starts from it (D723 §2)", () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const session = createSession(undefined);
  session.signIn("token");
  const loader: OrpheumLoader = {
    major: loaderMajor,
    minor: loaderMinor,
    core: { coreId: "k7xq2", fingerprint: "a-fingerprint", realm: "nas" },
    // A core that never answers: whatever the app draws from, it is not a read of its own.
    fetch: () => new Promise<Response>(() => undefined),
    openTogetherSocket: () => {
      throw new Error("no socket in this test");
    },
    onPathMove: () => () => undefined,
    session,
    setMediaCredentials: () => undefined,
    switchHousehold: () => undefined,
    firstRead: JSON.stringify({ me: admin }),
    deadEndSite: "https://orpheum-app.com/",
  };
  Reflect.set(window, loaderProperty, loader);
  const root = document.createElement("div");
  root.id = "root";
  document.body.append(root);
  let handed: Services | undefined;
  startTheClient({
    app: (services) => {
      handed = services;
      return <p>the app</p>;
    },
    startRefused: () => <p>refused</p>,
  });
  expect(handed?.firstRead?.me()).toEqual(admin);
  // The page's dead ends go where the loader's start was told, once (D807 §2).
  expect(handed?.deadEndSite).toBe("https://orpheum-app.com/");
});
