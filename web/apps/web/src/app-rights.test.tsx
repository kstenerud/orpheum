// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { describe, expect, it } from "vitest";

import { App } from "./app.tsx";
import { mount, servedBy, type Answers, type Heard } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

/** What the shell asks in the background once it mounts, whatever a test here cares about. */
const backgroundAnswers: Answers = {
  "GET /libraries": [200, { libraries: [] }],
  "GET /system/update": [200, { version: "v0.3.1", checkedAtMs: 0 }],
  "GET /unknown-failures": [200, { at: 0, kinds: [], startId: "a start" }],
  "GET /client-settings": [
    200,
    {
      screenRefreshFirstWaitSeconds: 2,
      screenRefreshLongestWaitSeconds: 30,
      screenRefreshFailedWaitSeconds: 5,
      interestSaidEverySeconds: 30,
      shouldShowDeveloperPages: false,
    },
  ],
  "GET /me/together": [200, { sessions: [] }],
  "GET /me/devices": [200, { devices: [] }],
};

describe("the app signed in (rights.ts)", () => {
  it("draws what the device's rights allow, never what its role says (D871 §12)", async () => {
    const pageFor = async (
      me: Record<string, unknown>,
    ): Promise<{ hasSign: boolean; hasHome: boolean; asked: string[] }> => {
      const heard: Heard[] = [];
      const services = servedBy(
        {
          ...backgroundAnswers,
          "GET /me": [200, { id: 1, name: "owner", ...me }],
          "GET /home": [200, { continueWatching: [] }],
          "GET /items": [200, { items: [], nextCursor: "" }],
          "GET /needs-attention": [200, { rootCount: 1, diskCount: 0, waitingRootCount: 0 }],
        },
        heard,
        "token",
      );
      const mounted = await mount(withServices(<App />, services));
      const rail = mounted.container.querySelector(".navigation__rail");
      const shown = {
        hasSign: rail?.querySelector(".navigation__badge") !== null,
        hasHome: rail?.querySelector('a[href="/"]') !== null,
        asked: heard.map((request) => request.methodAndPath),
      };
      mounted.unmount();
      return shown;
    };
    const browsing = await pageFor({ role: "user", isAdmin: false, rights: ["browse", "signOut"] });
    expect(browsing.hasHome).toBe(true);
    expect(browsing.asked).toContain("GET /libraries");
    // An admin away from home where the server lets no admin administer from away: no Server's sign.
    const away = await pageFor({ role: "admin", isAdmin: true, rights: ["browse", "signOut"] });
    expect(away.hasSign).toBe(false);
    expect(away.asked).not.toContain("GET /needs-attention");
    // A guest in a Watch Together session: no Home, and no library read, which the core refuses.
    const guest = await pageFor({ role: "user", isAdmin: false, rights: ["signOut"] });
    expect(guest.hasHome).toBe(false);
    expect(guest.asked).not.toContain("GET /libraries");
  });
});
