// SPDX-License-Identifier: MPL-2.0

/**
 * Your libraries (your-libraries.tsx) in a real browser at a phone's width and a desk's: a long
 * name stands on one line at either, its row's Show on Home under it on the phone and beside it at
 * the desk (ui.md).
 */

import "./tokens.css";
import "./base.css";
import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";

import { AppShell } from "./app-shell.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { MeContext, type Me } from "./signed-in-me.ts";
import { mount, type Mounted } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";
import { YourLibraries } from "./your-libraries.tsx";

const ignore = (): void => undefined;

/** Two libraries: one whose name is a letter, one whose name is long for a phone. */
const libraries = [
  { id: 1, name: "F", kind: "film", titleCount: 120 },
  { id: 2, name: "Documentaries of the sea", kind: "film", titleCount: 8 },
];

const libraryOrder = { libraryIds: [1, 2], favoriteCount: 2 };

const signedIn: Me = {
  id: 1,
  name: "partner",
  role: "user",
  isAdmin: false,
  rights: ["browse", "signOut"],
  canManageAccount: true,
  canHostWatchTogether: false,
  canLinkTrakt: false,
  hasNoLibrary: false,
  preferences: {
    isDialogueBoostOn: false,
    limitedNetworkCapKbps: 1296,
    isAutoplayOn: true,
    soundRangeMode: "full" as const,
    leftOutOfHomeLibraryIds: [],
    libraryOrder,
  },
};

/** The page in its shell, mounted at a window this wide. */
async function pageShownAt(width: number): Promise<Mounted> {
  await page.viewport(width, 800);
  const services = testServices("token", "/your-libraries", (request) => {
    throw new Error(`this test's server answers nothing: ${request.method} ${request.url}`);
  });
  const shell = { libraries } as unknown as ShellBody;
  const me = { state: "loaded", value: signedIn } as const;
  return await mount(
    withServices(
      <MeContext value={{ me, readMeAgain: ignore, keepMe: ignore }}>
        <ShellReadContext value={{ state: "read", shell }}>
          <AppShell
            isAdmin={false}
            currentScreen="your-libraries"
            onSignOut={ignore}
            signedInAs={{ name: "partner", deviceName: undefined }}
            realm="lakehouse"
            libraryOrder={libraryOrder}
            onLibraryOrderChange={() => Promise.resolve()}
          >
            <YourLibraries />
          </AppShell>
        </ShellReadContext>
      </MeContext>,
      services,
    ),
  );
}

/** Where each row's name and its Show on Home stand, in the order drawn. */
function rowsOf(mounted: Mounted): { readonly name: DOMRect; readonly shown: DOMRect }[] {
  const rows = [...mounted.container.querySelectorAll<HTMLElement>(".your-libraries__row")];
  return rows.map((row) => ({
    name: row.querySelector(".your-libraries__name")?.getBoundingClientRect() ?? new DOMRect(),
    shown: row.querySelector(".switch")?.getBoundingClientRect() ?? new DOMRect(),
  }));
}

describe("Your libraries", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("stands a long name on one line at a phone's width, Show on Home under it", async () => {
    mounted = await pageShownAt(392);
    const [short, long] = rowsOf(mounted);
    expect(short?.name.height).toBeGreaterThan(0);
    expect(long?.name.height).toBe(short?.name.height);
    expect(long?.shown.top).toBeGreaterThanOrEqual(long?.name.bottom ?? Infinity);
  });

  // D838 K75 as amended (plan 8.4): one row while the name fits.
  it("stands a short name's Show on Home beside it at a phone's width", async () => {
    mounted = await pageShownAt(392);
    const [short] = rowsOf(mounted);
    expect(short?.name.height).toBeGreaterThan(0);
    expect(short?.shown.top).toBeLessThan(short?.name.bottom ?? -Infinity);
    expect(short?.shown.left).toBeGreaterThan(short?.name.right ?? Infinity);
  });

  // The owner, 2026-12-16: the list says what each part of it is, each line drawn as the other.
  it("draws the line over the favorites as the line over the rest, a rule after its words", async () => {
    mounted = await pageShownAt(1280);
    const drawn = (selector: string): string[] => {
      const line = mounted?.container.querySelector(selector) ?? document.body;
      const words = getComputedStyle(line);
      const rule = getComputedStyle(line, "::after");
      return [words.display, words.color, words.fontSize, words.minHeight, rule.height];
    };
    const rest = drawn(".libraries-list__line");
    expect(rest.at(-1)).toBe("1px");
    expect(drawn(".libraries-list__head-line")).toEqual(rest);
  });

  it("stands Show on Home beside the name at a desk's width", async () => {
    mounted = await pageShownAt(1280);
    const [, long] = rowsOf(mounted);
    expect(long?.name.height).toBeGreaterThan(0);
    expect(long?.shown.top).toBeLessThan(long?.name.bottom ?? -Infinity);
    expect(long?.shown.left).toBeGreaterThan(long?.name.right ?? Infinity);
  });
});
