// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { CompatResult } from "@orpheum/sdk/compat";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createUpdateWatch, type UpdateWatch } from "./app-update.ts";
import { useAnswersLiveVersionRefusal } from "./live-version-refusal.ts";
import { watchForNewerClient, type NewerClient } from "./newer-client.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import { markReload, mayReloadFrom } from "./reload-mark.ts";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";

/** D586's answer of a core that says the page is too old, in its own words. */
const pageTooOld: CompatResult = {
  kind: "answered",
  answerVersion: 2,
  role: "core",
  release: "v0.9.0",
  speaks: { api: [1, 1], protocol: [7, 7] },
  verdict: "askerTooOld",
  verdictMessage: "This page is older than the server. Reload it, or update the app.",
  recoveryUrl: "",
};

/** What the page says for that answer: its own words, not the core's (D785 §4). */
const pageTooOldWords =
  "This page is older than this server can work with. Reload it to get the server's own.";

let mounted: Mounted | undefined;
beforeEach(() => {
  window.sessionStorage.clear();
  const left = currentNotice();
  if (left !== undefined) {
    dismissNotice(left);
  }
});
afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  watchForNewerClient(undefined);
});

/** The page's live connection, as the hook hears it. */
function Live(props: {
  readonly isConnected: boolean;
  readonly refusalReason?: string | undefined;
}): null {
  useAnswersLiveVersionRefusal(props.isConnected, props.refusalReason);
  return null;
}

/** A page running build (none for a discovery's page), whose core answers D586's message compat. */
function pageOf(build: string | undefined, compat: CompatResult): UpdateWatch {
  const client: NewerClient = {
    ownScript: build,
    isServed: async () => await Promise.resolve(false),
    isLeftOutByWorker: async () => await Promise.resolve(false),
    storage: () => window.sessionStorage,
    reload: vi.fn<() => void>(),
    askCompat: async () => await Promise.resolve(compat),
  };
  const watch = createUpdateWatch(() => window.sessionStorage);
  watchForNewerClient(client, watch);
  return watch;
}

describe("the page's live connection refused for its version (D675 §9–10)", () => {
  it("says at once, on a page with no reload to mend it, why it could not connect, in D586's words", async () => {
    pageOf(undefined, pageTooOld);
    mounted = await mount(<Live isConnected={false} refusalReason="versionMismatch" />);
    await settleUntil(() => currentNotice() !== undefined);
    expect(currentNotice()?.text).toBe(pageTooOldWords);
  });

  it("says the versions differ where D586's message gives no words", async () => {
    pageOf(undefined, { kind: "couldNotAsk", reason: "no answer" });
    mounted = await mount(<Live isConnected={false} refusalReason="versionMismatch" />);
    await settleUntil(() => currentNotice() !== undefined);
    expect(currentNotice()?.text).toBe(
      "This page and the server are different versions, and one of them needs updating.",
    );
  });

  it("says nothing where the page reloads for it: the page is out of date, and reloads", async () => {
    const watch = pageOf("index-OLD.js", pageTooOld);
    mounted = await mount(<Live isConnected={false} refusalReason="versionMismatch" />);
    await Promise.resolve();
    expect(currentNotice()).toBeUndefined();
    expect(watch.isOutdated()).toBe(true);
  });

  it("says nothing of a refusal for another reason", async () => {
    pageOf(undefined, pageTooOld);
    mounted = await mount(<Live isConnected={false} refusalReason="signedOut" />);
    await Promise.resolve();
    expect(currentNotice()).toBeUndefined();
  });

  it("forgets the reload for a refused hello as a connection is welcomed, so a later refusal reloads again", async () => {
    pageOf("index-OLD.js", pageTooOld);
    markReload(window.sessionStorage, {
      build: "index-OLD.js",
      reason: "refusedHello",
      note: "n",
    });
    mounted = await mount(<Live isConnected />);
    expect(mayReloadFrom(window.sessionStorage, "index-OLD.js", "refusedHello")).toBe(true);
  });
});
