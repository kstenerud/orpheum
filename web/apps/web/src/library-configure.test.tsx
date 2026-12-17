// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { components } from "@orpheum/sdk";
import { afterEach, describe, expect, it } from "vitest";

import { LibraryConfigure } from "./library-configure.tsx";
import { automaticMagnification, magnificationKey } from "./magnification.ts";
import { MeContext } from "./signed-in-me.ts";
import {
  click,
  fire,
  mount,
  servedBy,
  settleUntil,
  type Heard,
  type Mounted,
  keyEvent,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { IsAdminContext } from "./is-admin.ts";

type LibraryBody = components["schemas"]["LibraryBody"];

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** A library of kind, its other fields as any. */
function library(id: number, name: string, kind: LibraryBody["kind"]): LibraryBody {
  return {
    id,
    name,
    titleCount: 0,
    kind,
    metadataSource: "tmdb",
    changeDetection: "watch",
    checkEveryHours: 6,
    isWritable: true,
    createdAt: 0,
  };
}

/** The person's choices: Home movies (3) left out of Home. */
const preferences = {
  isDialogueBoostOn: false,
  isLevellingOn: true,
  isAutoplayOn: true,
  soundRange: "full" as const,
  leftOutOfHomeLibraryIds: [3],
  libraryOrder: { libraryIds: [], favoriteCount: 0 },
};

/** Who is signed in, carrying the person's choices (D480 §2). */
const signedIn = {
  id: 1,
  name: "owner",
  role: "user",
  isAdmin: false,
  canManageAccount: true,
  canHostWatchTogether: false,
  canLinkTrakt: false,
  hasNoLibrary: false,
  showsDebugTools: false,
  preferences,
} as const;

/**
 * A library's Configure, opened, over a stand-in server that hears what is sent; an admin's if isAdmin.
 * Drawn alone it reads who is signed in itself; within the shell's reading (isInShell), it reads nothing.
 */
async function configured(
  of: LibraryBody,
  heard: Heard[] = [],
  {
    isAdmin = false,
    isInShell = false,
  }: { readonly isAdmin?: boolean; readonly isInShell?: boolean } = {},
): Promise<HTMLElement> {
  const configure = (
    <IsAdminContext value={isAdmin}>
      <LibraryConfigure library={of} />
    </IsAdminContext>
  );
  const me = { state: "loaded", value: signedIn } as const;
  mounted = await mount(
    withServices(
      isInShell ? (
        <MeContext value={{ me, readMeAgain: () => undefined, keepMe: () => undefined }}>
          {configure}
        </MeContext>
      ) : (
        configure
      ),
      servedBy(
        {
          "GET /me": [200, signedIn],
          "GET /me/preferences": [200, preferences],
          "PUT /me/preferences": [204, {}],
        },
        heard,
      ),
    ),
  );
  await click(
    mounted.container.querySelector<HTMLButtonElement>(
      ':is(button, [role=button])[aria-label="Configure"]',
    ),
  );
  await settleUntil(
    () => mounted?.container.querySelector('dialog input[type="checkbox"]') !== null,
  );
  return mounted.container;
}

/** Each of the dialog's checkboxes, by its label, and whether it is checked. */
function choices(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLInputElement>('dialog input[type="checkbox"]')].map(
    (box) => `${box.closest("label")?.textContent ?? ""}:${String(box.checked)}`,
  );
}

/** The bodies of what was put of the person's choices. */
function puts(heard: readonly Heard[]): unknown[] {
  return heard
    .filter((request) => request.methodAndPath === "PUT /me/preferences")
    .map((request) => request.body);
}

describe("a library's Configure (the owner, 2026-10-27; D366 §5)", () => {
  // D722: Films and Series are gone, and their Show in Films and Show in Series with them.
  it.each(["film", "series"] as const)(
    "offers a %s library Show on Home alone, named for the library",
    async (kind) => {
      const page = await configured(library(1, "Films", kind));
      expect(page.querySelector("dialog")?.getAttribute("aria-label")).toBe("Films");
      expect(choices(page)).toEqual(["Show on Home:true"]);
      expect(page.textContent).not.toContain("Show in");
    },
  );

  it("sets this device's posters a row too, as every page of posters' gear does (D694 §3)", async () => {
    const page = await configured(library(1, "Films", "film"));
    const before = document.documentElement.style.getPropertyValue("--poster-width");
    await click(
      page.querySelector<HTMLElement>(
        'dialog :is(button, [role=button])[aria-label="Smaller posters"]',
      ),
    );
    expect(localStorage.getItem(magnificationKey)).toBe(String(automaticMagnification() + 1));
    expect(document.documentElement.style.getPropertyValue("--poster-width")).not.toBe(before);
    localStorage.clear();
    document.documentElement.removeAttribute("style");
  });

  it("closes by the Done at its foot, which is a button by role (the owner, 2026-12-13)", async () => {
    const page = await configured(library(1, "Films", "film"));
    const done = page.querySelector<HTMLElement>("dialog footer [role='button']");
    expect(done?.textContent).toBe("Done");
    await click(done);
    await settleUntil(() => page.querySelector("dialog") === null);
    expect(page.querySelector("dialog")).toBeNull();
  });

  it("shows a library left out of Home unchecked, and puts it back in when checked", async () => {
    const heard: Heard[] = [];
    const page = await configured(library(3, "Home movies", "other"), heard);
    expect(choices(page)).toEqual(["Show on Home:false"]);
    expect(page.textContent).not.toContain("Show in");
    const [home] = page.querySelectorAll<HTMLInputElement>('dialog input[type="checkbox"]');
    await click(home);
    await settleUntil(() => puts(heard).length > 0);
    expect(puts(heard)).toEqual([{ leftOutOfHomeLibraryIds: [] }]);
  });

  it("leaves a library out of Home when its Show on Home is unchecked", async () => {
    const heard: Heard[] = [];
    const page = await configured(library(1, "Films", "film"), heard);
    expect(choices(page)).toContain("Show on Home:true");
    const [home] = page.querySelectorAll<HTMLInputElement>('dialog input[type="checkbox"]');
    await click(home);
    await settleUntil(() => puts(heard).length > 0);
    expect(puts(heard)).toEqual([{ leftOutOfHomeLibraryIds: [3, 1] }]);
  });

  it("leads an admin to the library's own page, to manage it, and offers no one else the way (the owner, 2026-11-08)", async () => {
    const admins = await configured(library(7, "Films", "film"), [], { isAdmin: true });
    const manage = admins.querySelector<HTMLAnchorElement>("dialog a");
    expect(manage?.textContent).toBe("Manage this library");
    expect(manage?.getAttribute("href")).toBe("/libraries/7");
    mounted?.unmount();
    const someones = await configured(library(7, "Films", "film"));
    expect(someones.querySelector("dialog a")).toBeNull();
    expect(someones.textContent).not.toContain("Manage this library");
  });

  it("takes the person's choices from who the shell read as signed in, asking for nothing on opening (D480 §2)", async () => {
    const heard: Heard[] = [];
    const page = await configured(library(3, "Home movies", "other"), heard, { isInShell: true });
    expect(choices(page)).toEqual(["Show on Home:false"]);
    expect(heard).toEqual([]);
  });

  it("drawn alone, takes them from GET /me, and reads no choices of its own", async () => {
    const heard: Heard[] = [];
    await configured(library(1, "Films", "film"), heard);
    expect(heard.map((each) => each.methodAndPath)).not.toContain("GET /me/preferences");
  });

  it("closes on a remote's Back, and as Escape closes it, the dialog having no cross (D538 §2)", async () => {
    const page = await configured(library(1, "Films", "film"));
    const box = page.querySelector<HTMLInputElement>('dialog input[type="checkbox"]');
    box?.focus();
    const back = keyEvent("keydown", {
      key: "XF86Back",
      keyCode: 10_009,
      bubbles: true,
      cancelable: true,
    });
    await fire(box, back);
    expect(page.querySelector("dialog")).toBeNull();
    await click(
      page.querySelector<HTMLButtonElement>(':is(button, [role=button])[aria-label="Configure"]'),
    );
    await settleUntil(() => page.querySelector("dialog") !== null);
    await fire(page.querySelector("dialog"), new Event("cancel", { cancelable: true }));
    expect(page.querySelector("dialog")).toBeNull();
  });
});
