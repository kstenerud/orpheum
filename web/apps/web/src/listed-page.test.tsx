// SPDX-License-Identifier: MPL-2.0

// @vitest-environment happy-dom
import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { AppShell } from "./app-shell.tsx";
import { ShellReadContext, type ShellBody } from "./shell-read.ts";
import { mount, servedBy, settleUntil, type Heard } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

const ignore = (): void => undefined;

describe("Manage's places", () => {
  it("marks an admin's place in Manage's list while something on its page needs them, the warning icon at its end, its name saying so, no number (D538 §12)", async () => {
    // The shell's read counts what needs the admin, not by page (D723 §5): the list reads the pages.
    const shell = {
      libraries: [],
      attentionCount: 3,
      update: { isAvailable: false },
    } as unknown as ShellBody;
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(
        <ShellReadContext value={{ state: "read", shell }}>
          <AppShell
            isAdmin={true}
            canHostWatchTogether={true}
            currentScreen="jobs"
            onSignOut={ignore}
            signedInAs={{ name: "karl", deviceName: undefined }}
          >
            <p>screen</p>
          </AppShell>
        </ShellReadContext>,
        servedBy(
          {
            "GET /home": [200, { continueWatching: [] }], // the idle bar reads it ahead
            "GET /needs-attention": [
              200,
              { pages: { settings: { isProblem: true, itemCount: 3, items: [] } } },
            ],
          },
          heard,
        ),
      ),
    );
    const menu = mounted.container;
    const settings = (): Element | null =>
      menu.querySelector('.listed-pages__list a[href="/settings"]');
    await settleUntil(() => settings()?.getAttribute("aria-label") === "Settings, needs attention");
    expect(heard.filter((each) => each.methodAndPath === "GET /needs-attention")).toHaveLength(1);
    expect(settings()?.querySelector(".listed-pages__mark .warning-icon")).not.toBeNull();
    expect(settings()?.textContent).toBe("Settings");
    const system = menu.querySelector('.listed-pages__list a[href="/system"]');
    expect(system?.getAttribute("aria-label")).toBeNull();
    expect(system?.querySelector(".warning-icon")).toBeNull();
    mounted.unmount();
  });
});
