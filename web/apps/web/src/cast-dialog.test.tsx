// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { resumes, type Route } from "./router.ts";
import { PlayingOn } from "./cast-dialog.tsx";
import { LiveProvider } from "./live.tsx";
import { CastingLeft } from "./old-addresses.tsx";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  type Answers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { LinkGuestsCastContext } from "./play-guest.ts";

/** The cast this device sends, as the live connection says it, its receiver having said Use. */
const sending = {
  castId: 9,
  receiverDeviceId: 2,
  receiverName: "Fire TV",
  fileId: 4,
  itemName: "Metropolis",
  durationMs: 0,
  isAccepted: true,
};

// A person signed in has Local devices in its place (local-devices-sheet.test.tsx, D875).
describe("the session sheet's Playing on for those not signed in as a person (D752 §4)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** Playing on as element draws it, its live connection open, the page under it at route. */
  async function drawn(
    element: JSX.Element,
    answers: Answers = {},
    under: { readonly route?: Route; readonly heard?: Heard[] } = {},
  ): Promise<ReturnType<typeof fakeTogetherServer>> {
    const { route = { screen: "play", fileId: 4, start: resumes }, heard = [] } = under;
    const live = fakeTogetherServer();
    const services = servedBy(answers, heard, "token");
    services.navigation.go(route);
    mounted = await mount(
      withServices(<LiveProvider>{element}</LiveProvider>, {
        ...services,
        openTogetherSocket: live.openSocket,
      }),
    );
    await live.accept();
    return live;
  }

  /** Playing on over film 4's Play page, its live connection open; what it was told of closing. */
  async function opened(answers: Answers = {}): Promise<{
    readonly live: ReturnType<typeof fakeTogetherServer>;
    readonly onClose: ReturnType<typeof vi.fn>;
  }> {
    const onClose = vi.fn();
    const live = await drawn(<PlayingOn onClose={onClose} />, answers);
    return { live, onClose };
  }

  it("names its first choice This device, and This TV on a television (D740's board 44)", async () => {
    const { live } = await opened();
    await live.say({ type: "sending" });
    const firstName = (): string | null | undefined =>
      document.querySelector(".cast-picker__name")?.textContent;
    expect(firstName()).toBe("This device");
    mounted?.unmount();
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    try {
      const again = await opened();
      await again.live.say({ type: "sending" });
      expect(firstName()).toBe("This TV");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("says its first choice plays in this window, and on this TV on a television, where nothing plays yet (D740's slice 12)", async () => {
    const firstWhat = async (): Promise<string | null | undefined> => {
      const live = await drawn(<PlayingOn onClose={vi.fn()} />, {}, { route: { screen: "home" } });
      await live.say({ type: "sending" });
      const what = document.querySelector(".cast-picker__what")?.textContent;
      mounted?.unmount();
      mounted = undefined;
      return what;
    };
    expect(await firstWhat()).toBe("Plays here, in this window");
    vi.spyOn(Navigator.prototype, "userAgent", "get").mockReturnValue(
      "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 Chrome/87.0.4280.88 Safari/537.36",
    );
    try {
      expect(await firstWhat()).toBe("Plays here, on this TV");
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("asks before a guest by link's Stop casting lets go of their Chromecast, which only its confirm does (D822)", async () => {
    const stop = vi.fn();
    const cast = {
      isOffered: true,
      castingTo: "Living room",
      isBusy: false,
      problem: undefined,
      start: () => undefined,
      stop,
      airPlayGrants: undefined,
    };
    await drawn(
      <LinkGuestsCastContext value={{ cast, snapshot: undefined }}>
        <PlayingOn onClose={vi.fn()} />
      </LinkGuestsCastContext>,
    );
    await click(buttonWithText(document.body, "Stop casting"));
    expect(confirm()?.textContent).toContain("The film stops playing on Living room");
    expect(stop).not.toHaveBeenCalled();
    await click(buttonWithText(confirm() ?? document.body, "Stop casting"));
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

/** The confirm open now, if any. */
function confirm(): HTMLElement | null {
  return document.querySelector<HTMLElement>('[role="alertdialog"]');
}

describe("an old address of the casting page (D384 §2)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  /** /casting, as a history entry holds it, once the live connection says what this device sends. */
  async function leftAt(
    said: Readonly<Record<string, unknown>>,
  ): Promise<ReturnType<typeof servedBy>> {
    const live = fakeTogetherServer();
    const services = servedBy({}, [], "token");
    services.navigation.go({ screen: "casting" });
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CastingLeft />
        </LiveProvider>,
        { ...services, openTogetherSocket: live.openSocket },
      ),
    );
    await live.accept();
    expect(services.navigation.route()).toEqual({ screen: "casting" });
    await live.say(said);
    return services;
  }

  it("goes to the Play page of the film the cast plays, its remote, in its place", async () => {
    const services = await leftAt({ type: "sending", sending });
    expect(services.navigation.route()).toEqual({ screen: "play", fileId: 4, start: resumes });
    expect(services.navigation.behind()).toEqual([{ screen: "browse", library: 1 }]);
  });

  it("goes home where this device casts no film", async () => {
    const services = await leftAt({ type: "sending" });
    expect(services.navigation.route()).toEqual({ screen: "home" });
  });
});
