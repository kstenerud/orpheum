// SPDX-License-Identifier: MPL-2.0

// @vitest-environment happy-dom
import "./i18n.ts";

import { act, use, type JSX } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { AppShell } from "./app-shell.tsx";
import { localNetworkNoteDismissedKey } from "./local-network-note.tsx";
import { createNavigation } from "./navigation.ts";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { buttonNamed, buttonWithText, click, fire, mount, settleUntil } from "./test-dom.tsx";
import { fakePlace, testServices, withServices } from "./test-services.tsx";
import { CanStartTogetherContext } from "./together-can-start.ts";

const ignore = (): void => undefined;

/**
 * What a shell draws with its rail's Manage open, whose places are drawn only while it is
 * (drop-down.tsx): the whole page, the open list among it. A shell with no Manage is drawn as it is.
 */
async function drawnWithManageOpen(shell: JSX.Element): Promise<string> {
  const mounted = await mount(withServices(shell));
  const manage = buttonNamed(mounted.container, "Manage");
  if (manage !== undefined) {
    await click(manage);
  }
  const markup = mounted.container.innerHTML;
  mounted.unmount();
  return markup;
}

/** The row named name of the open Account menu. */
function accountRow(container: HTMLElement, name: string): HTMLElement | undefined {
  return [...container.querySelectorAll<HTMLElement>('dialog [role="menuitem"]')].find(
    (row) => row.textContent === name,
  );
}

/** Draws what a screen is told of starting Watch Together, as the sign over the film reads it. */
function CanStartProbe(): JSX.Element {
  return <output data-can-start={String(use(CanStartTogetherContext))} />;
}

describe("AppShell", () => {
  it("tells its screen whether the person may start Watch Together, as its tray offers it (D440 §6)", () => {
    for (const canHostWatchTogether of [true, false]) {
      const markup = renderToStaticMarkup(
        withServices(
          <AppShell
            isAdmin={false}
            canHostWatchTogether={canHostWatchTogether}
            currentScreen="browse"
            onSignOut={ignore}
            signedInAs={{ name: "partner", deviceName: undefined }}
          >
            <CanStartProbe />
          </AppShell>,
        ),
      );
      expect(markup).toContain(`data-can-start="${String(canHostWatchTogether)}"`);
    }
  });

  it("tells an admin away from home where they administer, under Manage, in place of its places (D297 §6)", async () => {
    const shell = async (administersFromHomeAt: string | undefined): Promise<string> =>
      await drawnWithManageOpen(
        <AppShell
          isAdmin={false}
          canHostWatchTogether={false}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={{ name: "karl", deviceName: undefined }}
          administersFromHomeAt={administersFromHomeAt}
        >
          <p>screen</p>
        </AppShell>,
      );
    const away = await shell("https://192-168-1-250.k7xq2.orpheum-core.com:8443");
    expect(away).toContain("Manage");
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
        <AppShell
          isAdmin={false}
          canHostWatchTogether={true}
          currentScreen="about"
          onSignOut={ignore}
          signedInAs={undefined}
        >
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
  it("links an admin to their account at the discovery, last under Manage, where the shell's read says one is", async () => {
    const drawn = async (isAdmin: boolean, adminAccountAt: string): Promise<Document> => {
      const shell = { adminAccountAt } as unknown as ShellBody;
      const markup = await drawnWithManageOpen(
        <ShellReadContext value={{ state: "read", shell }}>
          <AppShell
            isAdmin={isAdmin}
            canHostWatchTogether={true}
            currentScreen="about"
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
    // Last under Manage: the entry before it is Update, Manage's last place.
    expect(
      link?.closest("li")?.previousElementSibling?.querySelector("a")?.getAttribute("href"),
    ).toBe("/update");
    for (const [isAdmin, adminAccountAt] of [
      [true, ""],
      [false, "https://account.example"],
    ] as const) {
      expect((await drawn(isAdmin, adminAccountAt)).body.textContent).not.toContain(
        "Go to your Orpheum account",
      );
    }
  });

  it("shows the admin's destinations to an admin", async () => {
    const markup = await drawnWithManageOpen(
      <AppShell
        isAdmin={true}
        canHostWatchTogether={true}
        currentScreen="about"
        onSignOut={ignore}
        signedInAs={undefined}
      >
        <p>screen</p>
      </AppShell>,
    );
    expect(markup).toContain('href="/libraries"');
    expect(markup).toContain('href="/identify"');
    expect(markup).toContain('href="/settings"');
    expect(markup).toContain('href="/jobs"');
    expect(markup).toContain('href="/system"');
  });

  it("offers Watch Together only to a person whose role may host it", () => {
    const markup = renderToStaticMarkup(
      withServices(
        <AppShell
          isAdmin={false}
          canHostWatchTogether={false}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={undefined}
        >
          <p>screen</p>
        </AppShell>,
      ),
    );
    expect(markup).not.toContain("/watch-together");
    expect(markup).toContain('href="/browse"');
  });

  it("lists Network under Manage, after System and before Update (D528 §1, D538 §11)", async () => {
    const shell = (
      <AppShell
        isAdmin={true}
        canHostWatchTogether={true}
        currentScreen="jobs"
        onSignOut={ignore}
        signedInAs={{ name: "karl", deviceName: undefined }}
      >
        <p>screen</p>
      </AppShell>
    );
    const menu = await drawnWithManageOpen(shell);
    expect(menu).toMatch(
      /href="\/system"[^]*?href="\/network"[^>]*>[^]*?Network[^]*?href="\/update"/u,
    );
  });

  it("marks Libraries under Manage on the screens beneath it: a library's own page, creating one, its files", async () => {
    const drawnAt = (
      currentScreen: "library" | "new-library" | "files" | "users",
    ): Promise<string> =>
      drawnWithManageOpen(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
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
        /<a href="\/libraries" class="list-box__option" aria-current="page">/u,
      );
    }
    expect(await drawnAt("users")).not.toMatch(
      /<a href="\/libraries" class="list-box__option" aria-current="page">/u,
    );
  });

  it("offers an admin the pages for development at the foot of Manage only when asked to (the owner, 2026-10-17; D722 §9)", async () => {
    const markupWith = async (showsDeveloperPages: boolean): Promise<string> =>
      await drawnWithManageOpen(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={false}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={undefined}
          showsDeveloperPages={showsDeveloperPages}
        >
          <p>screen</p>
        </AppShell>,
      );
    expect(await markupWith(true)).toMatch(
      /href="\/update"[^]*<a href="\/ui-gallery"[^>]*>UI gallery<\/a>/u,
    );
    expect(await markupWith(false)).not.toContain('href="/ui-gallery"');
  });

  it("offers to switch household only while a discovery's loader runs the page (D308 §8)", async () => {
    let switched = 0;
    const shellWith = (onSwitchHousehold: (() => void) | undefined) =>
      withServices(
        <AppShell
          isAdmin={false}
          canHostWatchTogether={false}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={undefined}
          onSwitchHousehold={onSwitchHousehold}
        >
          <p>screen</p>
        </AppShell>,
      );
    expect(renderToStaticMarkup(shellWith(undefined))).not.toContain("Switch household");
    const shown = await mount(
      shellWith(() => {
        switched += 1;
      }),
    );
    await click(buttonNamed(shown.container, "Account"));
    await click(accountRow(shown.container, "Switch household"));
    shown.unmount();
    expect(switched).toBe(1);
  });

  // The owner, 2026-10-30: "Selecting 'sign out' should open a confirmation."
  it("asks before it signs out: only the question's Sign out signs out, Cancel keeps the person in", async () => {
    let signedOut = 0;
    const shown = await mount(
      withServices(
        <AppShell
          isAdmin={false}
          canHostWatchTogether={false}
          currentScreen="browse"
          onSignOut={() => {
            signedOut += 1;
          }}
          signedInAs={undefined}
        >
          <p>screen</p>
        </AppShell>,
      ),
    );
    const asked = (): HTMLElement | null =>
      shown.container.querySelector<HTMLElement>('dialog[aria-label="Sign out of this device?"]');
    await click(buttonNamed(shown.container, "Account"));
    await click(accountRow(shown.container, "Sign out"));
    expect(signedOut).toBe(0);
    const question = asked();
    expect(question?.tagName).toBe("DIALOG");
    expect(question?.textContent).toContain("Sign out of this device?");
    await click(buttonWithText(question ?? shown.container, "Cancel"));
    expect(asked()).toBeNull();
    expect(signedOut).toBe(0);
    await click(buttonNamed(shown.container, "Account"));
    await click(accountRow(shown.container, "Sign out"));
    await click(buttonWithText(asked() ?? shown.container, "Sign out"));
    shown.unmount();
    expect(signedOut).toBe(1);
  });

  it("closes a menu when one of its places is chosen, on a press outside it, and on Escape, drawing no Close", async () => {
    const services = testServices("token", "/browse?library=1");
    const mounted = await mount(
      withServices(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={undefined}
        >
          <p>screen</p>
        </AppShell>,
        services,
      ),
    );
    const button = buttonNamed(mounted.container, "Manage");
    const list = (): HTMLDialogElement | null => mounted.container.querySelector("dialog");
    await click(button);
    expect(button?.getAttribute("aria-expanded")).toBe("true");
    await click(list()?.querySelector('a[href="/jobs"]'));
    expect(list()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "jobs" });
    // A press outside it lands on its backdrop, the page behind being the browser's inert.
    await click(button);
    await fire(list(), new MouseEvent("click", { bubbles: true, clientX: 500, clientY: 500 }));
    expect(list()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "jobs" });
    await click(button);
    // A pop-up, not a dialog: no Close (D408 §2).
    expect(buttonNamed(mounted.container, "Close")).toBeUndefined();
    // Escape, which the browser tells a modal dialog as its cancel.
    await fire(list(), new Event("cancel", { cancelable: true }));
    expect(list()).toBeNull();
    expect(services.navigation.route()).toEqual({ screen: "jobs" });
    mounted.unmount();
  });

  it("closes the open menu on a remote's Back, its icon keeping focus, before Back goes anywhere", async () => {
    const services = testServices("token", "/browse?library=1");
    services.navigation.go({ screen: "about" });
    const mounted = await mount(
      withServices(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
          currentScreen="about"
          onSignOut={ignore}
          signedInAs={undefined}
        >
          <p>screen</p>
        </AppShell>,
        services,
      ),
    );
    const button = buttonNamed(mounted.container, "Manage");
    act(() => {
      button?.focus();
    });
    await click(button);
    const place = mounted.container.querySelector("dialog ul a");
    act(() => {
      if (place instanceof HTMLElement) {
        place.focus();
      }
    });
    await fire(
      place,
      new KeyboardEvent("keydown", {
        key: "Unidentified",
        keyCode: 461,
        bubbles: true,
        cancelable: true,
      }),
    );
    expect(mounted.container.querySelector("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(services.navigation.route()).toEqual({ screen: "about" });
    mounted.unmount();
  });

  // The owner's Fire TV, 2026-10-28: Silk's Back is the history's, never a key; "with the chooser
  // widget I can only exit without choosing by pressing the back button, which actually brings me
  // back a page."
  it("closes the open menu on the browser's own Back, a step of the history, and the page stays", async () => {
    const place = fakePlace("/browse?library=1");
    const navigation = createNavigation(place, false);
    navigation.go({ screen: "about" });
    const mounted = await mount(
      withServices(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
          currentScreen="about"
          onSignOut={ignore}
          signedInAs={undefined}
        >
          <p>screen</p>
        </AppShell>,
        { ...testServices("token"), navigation },
      ),
    );
    await click(buttonNamed(mounted.container, "Manage"));
    expect(mounted.container.querySelector("dialog")).not.toBeNull();
    await act(async () => {
      place.history.back();
      await Promise.resolve();
    });
    expect(mounted.container.querySelector("dialog")).toBeNull();
    expect(navigation.route()).toEqual({ screen: "about" });
    expect(navigation.behind()).toEqual([{ screen: "browse", library: 1 }]);
    // The next Back leaves the page, as it would have with the menu never opened.
    await act(async () => {
      place.history.back();
      await Promise.resolve();
    });
    expect(navigation.route()).toEqual({ screen: "browse", library: 1 });
    mounted.unmount();
  });

  // The owner, 2026-10-28: "moving left/right while in a chooser or menu closes it".
  it("closes the open menu on Left or Right, focus back on its icon, Up and Down moving within it", async () => {
    const mounted = await mount(
      withServices(
        <AppShell
          isAdmin={true}
          canHostWatchTogether={true}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={undefined}
        >
          <p>screen</p>
        </AppShell>,
      ),
    );
    const button = buttonNamed(mounted.container, "Manage");
    for (const key of ["ArrowLeft", "ArrowRight"]) {
      act(() => {
        button?.focus();
      });
      await click(button);
      const first = mounted.container.querySelector<HTMLElement>("dialog ul a");
      act(() => {
        first?.focus();
      });
      const arrow = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      await fire(first, arrow);
      expect(mounted.container.querySelector("dialog"), key).toBeNull();
      expect(arrow.defaultPrevented, key).toBe(true);
      expect(document.activeElement, key).toBe(button);
    }
    mounted.unmount();
  });

  it("says why the browser asks for the local network while it waits on the person, and goes once they answer or dismiss it (W2c item 8)", async () => {
    const asking = "Your browser is asking to reach devices on your network.";
    let tell: (isAsking: boolean) => void = () => undefined;
    const shell = withServices(
      <AppShell
        isAdmin={false}
        canHostWatchTogether={false}
        currentScreen="browse"
        onSignOut={ignore}
        signedInAs={undefined}
      >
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
            canHostWatchTogether={false}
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
    localStorage.removeItem(localNetworkNoteDismissedKey);
    const services = {
      ...testServices(),
      onLocalNetworkAsking: (listener: (isAsking: boolean) => void) => {
        listener(true);
        return () => undefined;
      },
    };
    const shell = (): JSX.Element =>
      withServices(
        <AppShell
          isAdmin={false}
          canHostWatchTogether={false}
          currentScreen="browse"
          onSignOut={ignore}
          signedInAs={undefined}
        >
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
      localStorage.removeItem(localNetworkNoteDismissedKey);
    }
  });

  // The owner's Fire TV, 2026-10-28: "I get a message 'Your browser is asking to reach devices on
  // your network', but the browser doesn't surface anything asking for permissions."
  it("says nothing of the local network's prompt on a Fire TV, whose Silk never shows one", async () => {
    const asking = "Your browser is asking to reach devices on your network.";
    localStorage.removeItem(localNetworkNoteDismissedKey);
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
            canHostWatchTogether={false}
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
