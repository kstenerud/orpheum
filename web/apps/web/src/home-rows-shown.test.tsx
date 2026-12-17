// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { browserStorage } from "./browser-storage.ts";
import { Home } from "./home.tsx";
import { homeRowsShownKey, rememberedRowsShown, type HomeRowKind } from "./home-rows-shown.ts";
import type { Resource } from "./resource.ts";
import { MeContext, type Me } from "./signed-in-me.ts";
import type { Services } from "./services.ts";
import { mount, servedBy, settleUntil, unanswered, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** Account id as the shell's read of who is signed in answers it. */
function accountNumbered(id: number): Me {
  return {
    id,
    name: `person ${String(id)}`,
    role: "user",
    isAdmin: false,
    canHostWatchTogether: false,
    canLinkTrakt: false,
    canManageAccount: true,
    hasNoLibrary: false,
    showsDebugTools: false,
  };
}

/** Home signed in as account, as the shell shows it: undefined for the shell's read under way. */
function homeOf(services: Services, account?: number): JSX.Element {
  const me: Resource<Me> =
    account === undefined
      ? { state: "loading" }
      : { state: "loaded", value: accountNumbered(account) };
  return withServices(
    <MeContext value={{ me, readMeAgain: () => undefined, keepMe: () => undefined }}>
      <Home />
    </MeContext>,
    services,
  );
}

/** Keeps on this device the rows each account last showed, last the account to draw Home last. */
function keepRows(byAccount: Readonly<Record<number, readonly HomeRowKind[]>>, last: number): void {
  browserStorage().setItem(homeRowsShownKey, JSON.stringify({ last, byAccount }));
}

const libraries = { libraries: [{ id: 1, name: "Films", kind: "film" }] };

const homeAnswer = {
  newestFilms: [
    { id: 8, name: "Nosferatu", identificationState: "identified", libraryId: 1, addedAt: 8 },
  ],
};

describe("Home's rows from its first frame (the owner, 2026-11-28)", () => {
  let mounted: Mounted | undefined;
  beforeEach(() => {
    browserStorage().removeItem(homeRowsShownKey);
  });
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    browserStorage().removeItem(homeRowsShownKey);
  });

  it("draws the rows this device last showed, headings and waiting posters, until the read answers", async () => {
    keepRows({ 1: ["continueWatching", "film"] }, 1);
    const waiting = servedBy(
      { "GET /home": [unanswered], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(homeOf(waiting, 1));
    const { container } = mounted;
    const headings = [...container.querySelectorAll("h2")].map((each) => each.textContent);
    expect(headings).toEqual(["Continue watching", "New films"]);
    expect(container.querySelectorAll(".poster-waiting").length).toBeGreaterThan(0);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
  });

  it("replaces them with the answer's rows, and remembers the rows it drew", async () => {
    keepRows({ 1: ["continueWatching", "film"] }, 1);
    const answered = servedBy(
      { "GET /home": [200, homeAnswer], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(homeOf(answered, 1));
    const { container } = mounted;
    await settleUntil(() => container.querySelector(".poster-card__name") !== null);
    expect([...container.querySelectorAll("h2")].map((each) => each.textContent)).toEqual([
      "New films",
    ]);
    expect(container.querySelector(".poster-waiting")).toBeNull();
    expect(rememberedRowsShown(1)).toEqual(["film"]);
  });

  it("draws no row before the read answers on a device that remembers none", async () => {
    const waiting = servedBy(
      { "GET /home": [unanswered], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(homeOf(waiting, 1));
    expect(mounted.container.querySelectorAll("h2")).toHaveLength(0);
    expect(mounted.container.querySelector(".poster-waiting")).toBeNull();
  });

  it("draws the rows its own account last showed, never another account's (the owner, 2026-12-07)", async () => {
    keepRows({ 1: ["continueWatching", "film"], 2: ["series"] }, 1);
    const waiting = servedBy(
      { "GET /home": [unanswered], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(homeOf(waiting, 2));
    const headings = [...mounted.container.querySelectorAll("h2")].map((each) => each.textContent);
    expect(headings).toEqual(["New series"]);
  });

  it("keeps the rows each account drew apart, an account with none drawing no row", async () => {
    keepRows({ 1: ["continueWatching", "film"] }, 1);
    const answered = servedBy(
      { "GET /home": [200, homeAnswer], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(homeOf(answered, 2));
    await settleUntil(() => mounted?.container.querySelector(".poster-card__name") !== null);
    expect(rememberedRowsShown(2)).toEqual(["film"]);
    expect(rememberedRowsShown(1)).toEqual(["continueWatching", "film"]);
    expect(rememberedRowsShown(3)).toEqual([]);
  });

  it("draws the rows of the account that drew Home last until the shell knows who is signed in", async () => {
    keepRows({ 1: ["continueWatching"], 2: ["series"] }, 2);
    const waiting = servedBy(
      { "GET /home": [unanswered], "GET /libraries": [200, libraries] },
      [],
      "token",
    );
    mounted = await mount(homeOf(waiting));
    const headings = [...mounted.container.querySelectorAll("h2")].map((each) => each.textContent);
    expect(headings).toEqual(["New series"]);
  });
});
