// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

/**
 * The first read a page's start hands the client (D723 §2, §6): the shell and the screen draw
 * together from it, in the first render, and the client asks none of what it carries; with none
 * handed, or one refused, or a screen not the address's, the client reads as before.
 */

import "./i18n.ts";

import type { components } from "@orpheum/sdk/gen/api";
import { describe, expect, it, vi } from "vitest";

import { App } from "./app.tsx";
import { firstReadHanded } from "./first-read.ts";
import { mount, settleUntil, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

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
} as unknown as components["schemas"]["UserBody"];

/** Home's answer: one new film. */
const home = {
  continueWatching: [],
  nextUp: [],
  newestFilms: [
    { id: 7, name: "Metropolis", identificationState: "identified", libraryId: 1, addedAtMs: 7 },
  ],
  newestSeries: [],
};

const film = {
  id: 7,
  kind: "film",
  name: "Metropolis",
  identificationState: "identified",
  art: {},
  versions: [],
};

const series = {
  id: 6,
  kind: "series",
  name: "Show Name",
  art: {},
  seasons: [{ seasonNumber: 1, episodeCount: 1 }],
};

/** A first read of screen, saying no sessions and no cast where hasElsewhere. */
function readOf(screen: unknown, hasElsewhere = true): string {
  return JSON.stringify({
    me: admin,
    screen,
    ...(hasElsewhere ? { playsElsewhere: { together: { sessions: [] } } } : {}),
  });
}

/** A server that never answers, each request heard as its method, path and query. */
function serverHeard(): {
  readonly heard: string[];
  readonly send: (request: Request) => Promise<Response>;
} {
  const heard: string[] = [];
  const send = (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    heard.push(`${request.method} ${url.pathname.replace(/^\/api\/v1/u, "")}${url.search}`);
    return new Promise<Response>((_resolve, reject) => {
      request.signal.addEventListener("abort", () => {
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  };
  return { heard, send };
}

/** The app at path, handed text as its first read, and what it asked. */
async function started(
  path: string,
  text: string | undefined,
): Promise<{ readonly mounted: Mounted; readonly heard: string[] }> {
  const { heard, send } = serverHeard();
  const services = testServices("token", path, send);
  // A session its last read said is a person's, as a reload of one is: its screen reads at once.
  services.session.noteKnownAs("person");
  const firstRead = firstReadHanded(text, services.session.token);
  const mounted = await mount(withServices(<App />, { ...services, firstRead }));
  return { mounted, heard };
}

const isMeRead = (each: string): boolean => /^GET \/me(\?|$)/u.test(each);

describe("the first read a page's start hands (D723 §2)", () => {
  it("draws the shell and Home in the first render, asking for neither, nor the sessions", async () => {
    const { mounted, heard } = await started("/", readOf({ name: "home", home }));
    expect(mounted.container.querySelector("nav.navigation:not([inert])")).not.toBeNull();
    expect(mounted.container.querySelector('a[href="/titles/7"]')).not.toBeNull();
    expect(heard.filter(isMeRead)).toEqual([]);
    expect(heard.filter((each) => each.startsWith("GET /home"))).toEqual([]);
    expect(heard.filter((each) => each.startsWith("GET /me/together"))).toEqual([]);
    mounted.unmount();
  });

  it("draws a title's page from it, asking nothing for the title", async () => {
    const { mounted, heard } = await started(
      "/titles/7",
      readOf({ name: "title", id: 7, item: film }),
    );
    await settleUntil(() => mounted.container.querySelector("h1")?.textContent === "Metropolis");
    expect(heard.filter((each) => /^GET \/items\/7(\?|$)/u.test(each))).toEqual([]);
    expect(heard.filter(isMeRead)).toEqual([]);
    mounted.unmount();
  });

  it("draws a series' page from it, asking nothing for the series", async () => {
    const { mounted, heard } = await started(
      "/series/6",
      readOf({ name: "series-page", id: 6, item: series }),
    );
    await settleUntil(() => mounted.container.querySelector("h1")?.textContent === "Show Name");
    expect(heard.filter((each) => /^GET \/items\/6(\?|$)/u.test(each))).toEqual([]);
    mounted.unmount();
  });
});

describe("with no first read to start from, the client reads as before (D723 §2)", () => {
  it("reads me, Home and the sessions with none handed", async () => {
    const { mounted, heard } = await started("/", undefined);
    await settleUntil(() => heard.includes("GET /home"));
    await settleUntil(() => heard.includes("GET /me/together"));
    expect(heard).toContain("GET /me?shell=true");
    mounted.unmount();
  });

  it("refuses a read that does not fit whole, and reads as before", async () => {
    const failed = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = JSON.stringify({ me: { ...admin, id: "one" }, screen: { name: "home", home } });
    const { mounted, heard } = await started("/", broken);
    await settleUntil(() => heard.includes("GET /home"));
    expect(heard).toContain("GET /me?shell=true");
    expect(failed).toHaveBeenCalled();
    failed.mockRestore();
    mounted.unmount();
  });

  it("reads the title where the read's screen is another's", async () => {
    const { mounted, heard } = await started(
      "/titles/8",
      readOf({ name: "title", id: 7, item: film }),
    );
    await settleUntil(() => heard.includes("GET /items/8"));
    expect(heard.filter(isMeRead)).toEqual([]);
    mounted.unmount();
  });

  it("reads the series where the read's season is not the address's", async () => {
    const { mounted, heard } = await started(
      "/series/6?season=2",
      readOf({ name: "series-page", id: 6, item: series }),
    );
    await settleUntil(() => heard.some((each) => /^GET \/items\/6\?season=2$/u.test(each)));
    mounted.unmount();
  });

  it("reads the sessions where the read carries nothing of what plays elsewhere", async () => {
    const { mounted, heard } = await started("/", readOf({ name: "home", home }, false));
    await settleUntil(() => heard.includes("GET /me/together"));
    expect(heard.filter((each) => each.startsWith("GET /home"))).toEqual([]);
    mounted.unmount();
  });
});
