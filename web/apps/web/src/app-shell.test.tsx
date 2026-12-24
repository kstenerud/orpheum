// SPDX-License-Identifier: MPL-2.0

// @vitest-environment happy-dom
import "./i18n.ts";

import { act, use, type JSX } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import { isNoteDismissedKey } from "./local-network-note.tsx";
import { NowPlayingBarDrawnContext } from "./now-playing-bar-drawn.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { buttonNamed, buttonWithText, click, mount, settleUntil } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

const ignore = (): void => undefined;

/**
 * What a shell draws on one of Admin's pages, in a window with room: the whole page, Admin's list
 * beside the screen among it (listed-pages-frame.tsx, D722 §9).
 */
async function drawnOnAdmin(shell: JSX.Element): Promise<string> {
  const mounted = await mount(withServices(shell));
  const markup = mounted.container.innerHTML;
  mounted.unmount();
  return markup;
}

describe("AppShell", () => {
  it("tells an admin away from home where they administer, under Admin, in place of its places (D297 §6)", async () => {
    const shell = async (administersFromHomeAt: string | undefined): Promise<string> =>
      await drawnOnAdmin(
        <AppShell
          isAdmin={false}
          currentScreen="admin"
          onSignOut={ignore}
          signedInAs={{ name: "karl", deviceName: undefined }}
          administersFromHomeAt={administersFromHomeAt}
        >
          <p>screen</p>
        </AppShell>,
      );
    const away = await shell("https://192-168-1-250.k7xq2.orpheum-core.com:8443");
    expect(away).toContain("Server");
    expect(away).toContain(
      'You administer this server from home, at <a href="https://192-168-1-250.k7xq2.orpheum-core.com:8443">',
    );
    expect(away).not.toContain("/libraries");
    expect(await shell("")).toContain("on its own page or the discovery's page at home");
    // A person who is no admin is told nothing of administering.
    expect(await shell(undefined)).not.toContain("You administer this server");
  });

  it("takes a person home at the rail's Home", async () => {
    const services = testServices(undefined, "/about");
    const mounted = await mount(
      withServices(
        <AppShell isAdmin={false} currentScreen="about" onSignOut={ignore} signedInAs={undefined}>
          <p>screen</p>
        </AppShell>,
        services,
      ),
    );
    await click(mounted.container.querySelector('.navigation__rail a[href="/"]'));
    expect(services.navigation.route()).toEqual({ screen: "home" });
    mounted.unmount();
  });

  // An admin who connected the server to a discovery with accounts reaches theirs from the menu
  // (the owner, 2026-11-20).
  it("links an admin to their account at the discovery, last under Admin, where the shell's read says one is", async () => {
    const drawn = async (isAdmin: boolean, adminAccountOrigin: string): Promise<Document> => {
      const shell = { adminAccountOrigin } as unknown as ShellBody;
      const markup = await drawnOnAdmin(
        <ShellReadContext value={{ state: "read", shell }}>
          <AppShell
            isAdmin={isAdmin}
            currentScreen="system"
            onSignOut={ignore}
            signedInAs={undefined}
          >
            <p>screen</p>
          </AppShell>
        </ShellReadContext>,
      );
      return new DOMParser().parseFromString(markup, "text/html");
    };
    const linked = await drawn(true, "https://account.example");
    const link = [...linked.querySelectorAll("a")].find(
      (each) => each.textContent === "Go to your Orpheum account",
    );
    expect(link?.getAttribute("href")).toBe("https://account.example");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noreferrer noopener");
    // Last under Admin: the entry before it is Developer, Admin's last place (R72).
    expect(
      link?.closest("li")?.previousElementSibling?.querySelector("a")?.getAttribute("href"),
    ).toBe("/developer");
    for (const [isAdmin, adminAccountOrigin] of [
      [true, ""],
      [false, "https://account.example"],
    ] as const) {
      expect((await drawn(isAdmin, adminAccountOrigin)).body.textContent).not.toContain(
        "Go to your Orpheum account",
      );
    }
  });

  it("shows the admin's destinations to an admin", async () => {
    const markup = await drawnOnAdmin(
      <AppShell isAdmin={true} currentScreen="system" onSignOut={ignore} signedInAs={undefined}>
        <p>screen</p>
      </AppShell>,
    );
    expect(markup).toContain('href="/libraries"');
    // Needs a match is beneath Libraries, not among the destinations (D832 §2).
    expect(markup).not.toContain('href="/identify"');
    expect(markup).toContain('href="/settings"');
    expect(markup).toContain('href="/jobs"');
    expect(markup).toContain('href="/system"');
  });

  it("gives Calibrate display the whole screen: no navigation beside it, no bar under it (D814 C7)", () => {
    /** Says whether the shell draws the bar under it. */
    function BarSaid(): JSX.Element {
      return <p>{use(NowPlayingBarDrawnContext) ? "bar" : "no bar"}</p>;
    }
    const drawnAt = (screen: "this-device" | "calibrate-display"): string =>
      renderToStaticMarkup(
        withServices(
          <AppShell
            isAdmin={false}
            currentScreen={screen}
            onSignOut={ignore}
            signedInAs={undefined}
          >
            <BarSaid />
          </AppShell>,
        ),
      );
    expect(drawnAt("this-device")).toContain('href="/browse"');
    expect(drawnAt("this-device")).toContain("<p>bar</p>");
    expect(drawnAt("calibrate-display")).not.toContain('href="/browse"');
    expect(drawnAt("calibrate-display")).toContain("<p>no bar</p>");
  });

  it("draws Calibrate display in no frame, so a remote's Left reaches no unseen list under it (D814 C7)", () => {
    const drawnAt = (screen: "sound-timing" | "calibrate-display"): string =>
      renderToStaticMarkup(
        withServices(
          <AppShell
            isAdmin={false}
            currentScreen={screen}
            onSignOut={ignore}
            signedInAs={undefined}
          >
            <p>page</p>
          </AppShell>,
        ),
      );
    expect(drawnAt("sound-timing")).toContain("listed-pages");
    expect(drawnAt("calibrate-display")).not.toContain("listed-pages");
  });

  it("offers Watch Together only to a person whose role may host it", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <AppShell isAdmin={false} currentScreen="browse" onSignOut={ignore} signedInAs={undefined}>
          <p>screen</p>
        </AppShell>,
      ),
    );
    expect(markup).not.toContain("/watch-together");
    expect(markup).toContain('href="/browse"');
  });

  it("lists Network under Admin, after System and before Update (D528 §1, D538 §11)", async () => {
    const shell = (
      <AppShell
        isAdmin={true}
        currentScreen="jobs"
        onSignOut={ignore}
        signedInAs={{ name: "karl", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>
    );
    const menu = await drawnOnAdmin(shell);
    expect(menu).toMatch(
      /href="\/system"[^]*?href="\/network"[^>]*>[^]*?Network[^]*?href="\/update"/u,
    );
  });

  it("calls the Users address People in the rail, the address unchanged (D833)", async () => {
    const menu = await drawnOnAdmin(
      <AppShell
        isAdmin={true}
        currentScreen="jobs"
        onSignOut={ignore}
        signedInAs={{ name: "karl", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>,
    );
    expect(menu).toMatch(/<a href="\/users"[^>]*>[^]*?People/u);
    expect(menu).not.toMatch(/<a href="\/users"[^>]*>[^<]*Users/u);
  });

  it("marks Libraries under Admin on the screens beneath it: a library's own page, creating one, its files", async () => {
    const drawnAt = (
      currentScreen: "library" | "new-library" | "files" | "users",
    ): Promise<string> =>
      drawnOnAdmin(
        <AppShell
          isAdmin={true}
          currentScreen={currentScreen}
          onSignOut={ignore}
          signedInAs={{ name: "karl", deviceName: undefined }}
        >
          <p>screen</p>
        </AppShell>,
      );
    for (const screen of ["library", "new-library", "files"] as const) {
      const markup = await drawnAt(screen);
      expect(markup).toMatch(
        /<a href="\/libraries" class="listed-pages__row listed-pages__row--current" aria-current="page">/u,
      );
    }
    expect(await drawnAt("users")).not.toMatch(
      /<a href="\/libraries" class="listed-pages__row listed-pages__row--current" aria-current="page">/u,
    );
  });

  it("offers an admin the pages for development at the foot of Admin only when asked to (the owner, 2026-10-17; D722 §9)", async () => {
    const markupWith = async (showsDeveloperPages: boolean): Promise<string> =>
      await drawnOnAdmin(
        <AppShell
          isAdmin={true}
          currentScreen="system"
          onSignOut={ignore}
          signedInAs={undefined}
          showsDeveloperPages={showsDeveloperPages}
        >
          <p>screen</p>
        </AppShell>,
      );
    expect(await markupWith(true)).toMatch(
      /href="\/update"[^]*<a href="\/ui-gallery"[^>]*>[^]*?UI gallery/u,
    );
    expect(await markupWith(false)).not.toContain('href="/ui-gallery"');
  });

  it("offers to switch household only while a discovery's loader runs the page (D308 §8)", async () => {
    let switched = 0;
    const shellWith = (onSwitchHousehold: (() => void) | undefined) =>
      withServices(
        <AppShell
          isAdmin={false}
          currentScreen="switch-user"
          onSignOut={ignore}
          signedInAs={undefined}
          onSwitchHousehold={onSwitchHousehold}
        >
          <p>screen</p>
        </AppShell>,
      );
    // It is on Switch user or sign out, beside Sign out (D726 §2), whose code loads as it opens.
    const offered = async (onSwitchHousehold: (() => void) | undefined) => {
      const shown = await mount(shellWith(onSwitchHousehold));
      await settleUntil(() => shown.container.querySelector("main h1") !== null);
      const main = shown.container.querySelector("main") ?? shown.container;
      return { shown, button: buttonNamed(main, "Switch household") };
    };
    const without = await offered(undefined);
    expect(without.button).toBeUndefined();
    without.shown.unmount();
    const withIt = await offered(() => {
      switched += 1;
    });
    await click(withIt.button);
    withIt.shown.unmount();
    expect(switched).toBe(1);
  });

  // The owner, 2026-10-30: "Selecting 'sign out' should open a confirmation."
  it("asks before it signs out: only the question's Sign out signs out, Cancel keeps the person in", async () => {
    let signedOut = 0;
    const shown = await mount(
      withServices(
        <AppShell
          isAdmin={false}
          currentScreen="switch-user"
          onSignOut={() => {
            signedOut += 1;
          }}
          signedInAs={undefined}
        >
          <p>screen</p>
        </AppShell>,
      ),
    );
    // Sign out is on Switch user or sign out (D725 §2), whose code loads as it opens.
    await settleUntil(() => shown.container.querySelector("main h1") !== null);
    const signOut = (): HTMLElement | undefined =>
      buttonNamed(shown.container.querySelector("main") ?? shown.container, "Sign out");
    const asked = (): HTMLElement | null =>
      shown.container.querySelector<HTMLElement>('dialog[aria-label="Sign out of this device?"]');
    await click(signOut());
    expect(signedOut).toBe(0);
    const question = asked();
    expect(question?.tagName).toBe("DIALOG");
    expect(question?.textContent).toContain("Sign out of this device?");
    await click(buttonWithText(question ?? shown.container, "Cancel"));
    expect(asked()).toBeNull();
    expect(signedOut).toBe(0);
    await click(signOut());
    await click(buttonWithText(asked() ?? shown.container, "Sign out"));
    shown.unmount();
    expect(signedOut).toBe(1);
  });

  it("says why the browser asks for the local network while it waits on the person, and goes once they answer or dismiss it (W2c item 8)", async () => {
    const asking = "Your browser is asking to reach devices on your network.";
    let tell: (isAsking: boolean) => void = () => undefined;
    const shell = withServices(
      <AppShell isAdmin={false} currentScreen="browse" onSignOut={ignore} signedInAs={undefined}>
        <p>screen</p>
      </AppShell>,
      {
        ...testServices(),
        onLocalNetworkAsking: (listener) => {
          tell = listener;
          listener(true);
          return () => {
            tell = () => undefined;
          };
        },
      },
    );
    // Nothing asks where no loader tells of the prompt.
    expect(
      renderToStaticMarkup(
        withServices(
          <AppShell
            isAdmin={false}
            currentScreen="browse"
            onSignOut={ignore}
            signedInAs={undefined}
          >
            <p>screen</p>
          </AppShell>,
        ),
      ),
    ).not.toContain(asking);
    const shown = await mount(shell);
    await settleUntil(() => shown.container.textContent.includes(asking));
    expect(shown.container.textContent).toContain(asking);
    act(() => {
      tell(false);
    });
    await settleUntil(() => !shown.container.textContent.includes(asking));
    expect(shown.container.textContent).not.toContain(asking);
    act(() => {
      tell(true);
    });
    await settleUntil(() => shown.container.textContent.includes(asking));
    await click(buttonNamed(shown.container, "Dismiss"));
    expect(shown.container.textContent).not.toContain(asking);
    shown.unmount();
  });

  // The owner's Fire TV, 2026-10-29: Silk leaves the permission waiting for good, so the note "comes
  // back after each reload, and stays persistent on all pages until I dismiss it".
  it("remembers on this browser that its person dismissed the local network's note, past a reload", async () => {
    const asking = "Your browser is asking to reach devices on your network.";
    localStorage.removeItem(isNoteDismissedKey);
    const services = {
      ...testServices(),
      onLocalNetworkAsking: (listener: (isAsking: boolean) => void) => {
        listener(true);
        return () => undefined;
      },
    };
    const shell = (): JSX.Element =>
      withServices(
        <AppShell isAdmin={false} currentScreen="browse" onSignOut={ignore} signedInAs={undefined}>
          <p>screen</p>
        </AppShell>,
        services,
      );
    try {
      const first = await mount(shell());
      await settleUntil(() => first.container.textContent.includes(asking));
      await click(buttonNamed(first.container, "Dismiss"));
      first.unmount();
      // The page loaded again, the browser still asking.
      const again = await mount(shell());
      await settleUntil(() => again.container.textContent.includes("screen"));
      expect(again.container.textContent).not.toContain(asking);
      again.unmount();
    } finally {
      localStorage.removeItem(isNoteDismissedKey);
    }
  });

  // The owner's Fire TV, 2026-10-28: "I get a message 'Your browser is asking to reach devices on
  // your network', but the browser doesn't surface anything asking for permissions."
  it("says nothing of the local network's prompt on a Fire TV, whose Silk never shows one", async () => {
    const asking = "Your browser is asking to reach devices on your network.";
    localStorage.removeItem(isNoteDismissedKey);
    const userAgent = vi
      .spyOn(Navigator.prototype, "userAgent", "get")
      .mockReturnValue(
        "Mozilla/5.0 (Linux; Android 9; AFTSSS) AppleWebKit/537.36 (KHTML, like Gecko) Silk/138.19.9 like Chrome/138.0.7204.244 Safari/537.36",
      );
    try {
      const shown = await mount(
        withServices(
          <AppShell
            isAdmin={false}
            currentScreen="browse"
            onSignOut={ignore}
            signedInAs={undefined}
          >
            <p>screen</p>
          </AppShell>,
          {
            ...testServices(),
            onLocalNetworkAsking: (listener: (isAsking: boolean) => void) => {
              listener(true);
              return () => undefined;
            },
          },
        ),
      );
      await settleUntil(() => shown.container.textContent.includes("screen"));
      expect(shown.container.textContent).not.toContain(asking);
      shown.unmount();
    } finally {
      userAgent.mockRestore();
    }
  });
});
