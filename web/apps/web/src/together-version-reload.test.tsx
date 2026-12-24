// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import type { CompatResult } from "@orpheum/sdk/compat";
import { noRight, startingTuning } from "@orpheum/sdk/together";
import "./i18n.ts";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createUpdateWatch } from "./app-update.ts";
import type { StringStorage } from "./browser-storage.ts";
import { createNavigation } from "./navigation.ts";
import { watchForNewerClient, type NewerClient } from "./newer-client.ts";
import { currentNotice, dismissNotice } from "./notice.ts";
import { forgetReloadFor, markReload, mayReloadFrom } from "./reload-mark.ts";
import { ReloadWhenOutdated } from "./reload-when-outdated.tsx";
import { buttonWithText, click, mount, servedBy, settleUntil, type Mounted } from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";
import { fakeTogetherServer, iceOfSessionOne } from "./test-together.ts";
import { linkGuestsFrame } from "./app-shell.tsx";
import { GuestsWayIn } from "./play-join.tsx";

const welcome = {
  type: "welcome",
  rights: noRight,
  tuning: startingTuning,
  seq: 1,
  sessionId: 1,
  memberId: 2,
  deviceId: 8,
  group: { state: "idle", positionMs: 0, rate: 1, fileId: 0 },
  roster: [
    { id: 1, name: "Karl", isHost: true, devices: [{ id: 3, role: "video" }] },
    { id: 2, name: "Gran", devices: [{ id: 8, role: "video" }] },
  ],
};

const membership = JSON.stringify({ sessionId: 1, credential: "viewer-credential" });

const refused = {
  type: "error",
  error: { code: "versionMismatch", message: "m" },
  endsConnection: true,
};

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

/** D586's answer of a core that speaks the page's version. */
const versionsAgree: CompatResult = { ...pageTooOld, verdict: "ok", verdictMessage: "" };

/** What the page says for pageTooOld: its own words, not the core's (D785 §4). */
const pageTooOldWords =
  "This page is older than this server can work with. Reload it to get the server's own.";

beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  const left = currentNotice();
  if (left !== undefined) {
    dismissNotice(left);
  }
});

afterEach(() => {
  watchForNewerClient(undefined);
  vi.restoreAllMocks();
});

/** A storage of the page's own, in memory, or one that keeps nothing, as a private window may. */
function memoryStorage(canKeep = true): StringStorage {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => {
      kept.set(key, value);
      if (!canKeep) {
        kept.delete(key);
      }
    },
    removeItem: (key) => {
      kept.delete(key);
    },
  };
}

/**
 * A guest by link alone, back in their session on a page of build (none for a discovery's page)
 * loaded (again), whose socket the server answers with said, D586's message answering compat: the
 * page, and how many times it reloaded.
 */
async function guestAnswered(
  said: Readonly<Record<string, unknown>>,
  page: { readonly build?: string | undefined; readonly compat?: CompatResult } = {},
): Promise<{ readonly mounted: Mounted; readonly reloads: () => number }> {
  const reload = vi.fn<() => void>();
  const watch = createUpdateWatch(() => window.sessionStorage);
  const client: NewerClient = {
    ownScript: "build" in page ? page.build : "index-OLD.js",
    isServed: async () => await Promise.resolve(false),
    isLeftOutByWorker: async () => await Promise.resolve(false),
    storage: () => window.sessionStorage,
    reload,
    askCompat: async () =>
      await Promise.resolve(page.compat ?? { kind: "couldNotAsk", reason: "no answer" }),
  };
  watchForNewerClient(client, watch);
  window.localStorage.setItem("orpheum.together.viewer", membership);
  const server = fakeTogetherServer();
  const services = {
    ...servedBy({ ...iceOfSessionOne, "GET /me/together": [200, { sessions: [] }] }, [], undefined),
    navigation: createNavigation(fakePlace("/together")),
    openTogetherSocket: server.openSocket,
  };
  const mounted = await mount(
    withServices(
      <>
        <ReloadWhenOutdated
          route={{ screen: "together" }}
          reload={() => {
            watch.beforeReload();
            reload();
          }}
          watch={watch}
        />
        <GuestsWayIn frame={linkGuestsFrame} />
      </>,
      services,
    ),
  );
  await click(buttonWithText(mounted.container, "Tap to continue"));
  await server.accept();
  await server.say(said);
  return { mounted, reloads: () => reload.mock.calls.length };
}

// A tab left open across an update speaks the old protocol, and the core refuses it (D675 §9): the
// page reloads, once in the tab's one mark, as an out-of-date page does; refused again, it says
// which side to update in D586's words, or that it is a bug where the versions agree (§10), and,
// with nowhere to go, no more: its pop-up's OK is the way on (D778 §4).
describe("a page the core refuses for its Watch Together version", () => {
  it("reloads once, keeping the membership; refused again after it, says D586's words and reloads no more", async () => {
    const first = await guestAnswered(refused, { compat: pageTooOld });
    await settleUntil(() => first.reloads() > 0);
    expect(first.reloads()).toBe(1);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(membership);
    first.mounted.unmount();
    const again = await guestAnswered(refused, { compat: pageTooOld }); // the page after the reload
    await settleUntil(() => again.mounted.container.textContent.includes(pageTooOldWords));
    expect(again.reloads()).toBe(0);
    expect(again.mounted.container.textContent).toContain(pageTooOldWords);
    expect(window.localStorage.getItem("orpheum.together.viewer")).toBe(membership);
    again.mounted.unmount();
  });

  it("refused again where the versions agree, says what failed is a bug", async () => {
    markReload(window.sessionStorage, {
      build: "index-OLD.js",
      reason: "refusedHello",
      note: "n",
    });
    const again = await guestAnswered(refused, { compat: versionsAgree });
    await settleUntil(() =>
      again.mounted.container.textContent.includes(
        "Watch Together could not connect. This is a bug, and has been logged.",
      ),
    );
    expect(again.mounted.container.textContent).toContain(
      "Watch Together could not connect. This is a bug, and has been logged.",
    );
    expect(again.reloads()).toBe(0);
    again.mounted.unmount();
  });

  it("where D586's message is not answered, says the versions differ, not which is the older", async () => {
    markReload(window.sessionStorage, {
      build: "index-OLD.js",
      reason: "refusedHello",
      note: "n",
    });
    const again = await guestAnswered(refused);
    await settleUntil(() =>
      again.mounted.container.textContent.includes(
        "This page and the server are different versions, and one of them needs updating.",
      ),
    );
    expect(again.mounted.container.textContent).toContain(
      "This page and the server are different versions, and one of them needs updating.",
    );
    expect(again.mounted.container.textContent).not.toContain("older");
    again.mounted.unmount();
  });

  it("on a discovery's page, which a reload does not mend, says D586's words at once and never reloads", async () => {
    const page = await guestAnswered(refused, { build: undefined, compat: pageTooOld });
    await settleUntil(() => page.mounted.container.textContent.includes(pageTooOldWords));
    expect(page.reloads()).toBe(0);
    page.mounted.unmount();
  });

  it("forgets it reloaded once a connection is welcomed, so a later update reloads again", async () => {
    markReload(window.sessionStorage, {
      build: "index-OLD.js",
      reason: "refusedHello",
      note: "n",
    });
    const welcomed = await guestAnswered(welcome);
    await settleUntil(() => mayReloadFrom(window.sessionStorage, "index-OLD.js", "refusedHello"));
    expect(mayReloadFrom(window.sessionStorage, "index-OLD.js", "refusedHello")).toBe(true);
    welcomed.mounted.unmount();
  });
});

describe("the tab's one reload mark (D675 §9)", () => {
  it("reloads once in a tab from a build for a reason, never where the tab keeps nothing, and again once forgotten", () => {
    const tab = memoryStorage();
    expect(mayReloadFrom(tab, "index-OLD.js", "refusedHello")).toBe(true);
    markReload(tab, { build: "index-OLD.js", reason: "refusedHello", note: "n" });
    expect(mayReloadFrom(tab, "index-OLD.js", "refusedHello")).toBe(false);
    forgetReloadFor(tab, "refusedHello");
    expect(mayReloadFrom(tab, "index-OLD.js", "refusedHello")).toBe(true);
    // A private window, and a page with no build of the core's own.
    expect(mayReloadFrom(memoryStorage(false), "index-OLD.js", "refusedHello")).toBe(false);
    expect(mayReloadFrom(tab, undefined, "refusedHello")).toBe(false);
  });

  it("keeps every reason a build reloaded for, so causes cannot take turns reloading it for ever", () => {
    const tab = memoryStorage();
    markReload(tab, { build: "index-OLD.js", reason: "clientServed index-NEW.js", note: "n" });
    markReload(tab, { build: "index-OLD.js", reason: "refusedHello", note: "n" });
    expect(mayReloadFrom(tab, "index-OLD.js", "clientServed index-NEW.js")).toBe(false);
    expect(mayReloadFrom(tab, "index-OLD.js", "refusedHello")).toBe(false);
    // A welcome forgets only the refused hello: it does not say the client served is this one.
    forgetReloadFor(tab, "refusedHello");
    expect(mayReloadFrom(tab, "index-OLD.js", "clientServed index-NEW.js")).toBe(false);
    // The build the reload brought starts the mark afresh.
    expect(mayReloadFrom(tab, "index-NEW.js", "refusedHello")).toBe(true);
  });
});
