// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { act, useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { myDevicesKey } from "./accounts.ts";
import { useDevicesOpen } from "./cast-devices-open.ts";
import { LiveProvider } from "./live.tsx";
import { useReadsMyDevicesAgainAsTheyChange } from "./my-devices.ts";
import {
  buttonWithText,
  click,
  mount,
  servedBy,
  settleAnswers,
  settleUntil,
  type Mounted,
} from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";
import { liveAndSession } from "./test-together.ts";
import { rememberAnswer } from "./use-resource.ts";

/** A device of the person's, as GET /me/devices lists it. */
function device(id: number, name: string, isThisDevice = false): Record<string, unknown> {
  return {
    id,
    name,
    platform: "web",
    addedAtMs: 0,
    lastUsedAtMs: Date.UTC(2026, 9, 25, 20, 0),
    isSignedIn: true,
    isByCode: false,
    isThisDevice,
  };
}

/** The Fire TV connected, as the live connection's ids say it, the same throughout. */
const connected: readonly number[] = [2];

/** Cast's menu, as far as its devices, while the connection reconnects: their names, or how their read stands. */
function Menu(): JSX.Element {
  const open = useDevicesOpen(connected, true);
  return (
    <p>{open.state === "loaded" ? open.value.map((each) => each.name).join(", ") : open.state}</p>
  );
}

describe("the devices Cast's menu lists while reconnecting (D480 §3, D564 §4)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("shows the list the tab came to hold while the menu was open as the menu's own read fails", async () => {
    let answerTheRead: (response: Response) => void = () => undefined;
    const server = testServices(undefined, "/browse?library=1", async () => {
      return await new Promise<Response>((answer) => {
        answerTheRead = answer;
      });
    });
    mounted = await mount(withServices(<Menu />, server));
    const shown = mounted.container.querySelector("p");
    expect(shown?.textContent).toBe("loading");
    // Another read of the tab's, the account page's, answers while the menu's own is under way.
    await act(async () => {
      rememberAnswer(myDevicesKey, [device(1, "Laptop", true), device(2, "Fire TV")]);
      await settleAnswers();
    });
    expect(shown?.textContent).toBe("Fire TV");
    await act(async () => {
      const body = { error: { code: "unavailable", message: "a note for developers" } };
      answerTheRead(Response.json(body, { status: 503 }));
      await settleAnswers();
    });
    expect(shown?.textContent).toBe("Fire TV");
  });
});

describe("the devices Cast's menu lists as one is renamed elsewhere (D752 §6)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  it("shows a device's new name the moment the server says the devices changed, the menu open", async () => {
    /** The page's live connection, as far as its count of device changes, and Cast's menu, opened. */
    function Page(): JSX.Element {
      const [changes, setChanges] = useState(0);
      const [isOpen, setIsOpen] = useState(false);
      useReadsMyDevicesAgainAsTheyChange(changes);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
            }}
          >
            Open the menu
          </button>
          <button
            type="button"
            onClick={() => {
              setChanges((count) => count + 1);
            }}
          >
            Devices changed
          </button>
          {isOpen ? <Opened /> : <p>closed</p>}
        </>
      );
    }
    function Opened(): JSX.Element {
      const open = useDevicesOpen(connected, false);
      return (
        <p>
          {open.state === "loaded" ? open.value.map((each) => each.name).join(", ") : open.state}
        </p>
      );
    }
    const asked: string[] = [];
    const server = testServices(undefined, "/browse?library=1", (request) => {
      asked.push(new URL(request.url).pathname);
      return Promise.resolve(
        Response.json({ devices: [device(1, "Laptop", true), device(2, "Living room")] }),
      );
    });
    mounted = await mount(withServices(<Page />, server));
    rememberAnswer(myDevicesKey, [device(1, "Laptop", true), device(2, "Fire TV")]);
    await click(buttonWithText(mounted.container, "Open the menu"));
    const shown = (): string | undefined => mounted?.container.querySelector("p")?.textContent;
    expect(shown()).toBe("Fire TV");
    expect(asked).toEqual([]); // the list held names the Fire TV (D480 §3)
    await click(buttonWithText(mounted.container, "Devices changed"));
    await act(async () => {
      await settleAnswers();
    });
    expect(asked).toEqual(["/api/v1/me/devices"]);
    expect(shown()).toBe("Living room");
  });
});

describe("the devices Cast's menu lists as a Watch Together session ends elsewhere (D384 §3)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
  });

  // The owner, 2026-12-23: the television stayed off Cast's menu after its session ended, until a
  // reload, the list held still saying it was in the person's session.
  it("lists a television again once the server says the person's part in a session changed", async () => {
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [device(1, "Laptop", true), device(2, "Fire TV")] }],
        "GET /me/together": [200, { sessions: [] }],
      },
      [],
      "token",
    );
    const sockets = liveAndSession();
    mounted = await mount(
      withServices(
        <LiveProvider>
          <Opened />
        </LiveProvider>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await act(async () => {
      rememberAnswer(myDevicesKey, [
        device(1, "Laptop", true),
        { ...device(2, "Fire TV"), isInYourWatchTogether: true },
      ]);
      await settleAnswers();
    });
    const shown = (): string | undefined => mounted?.container.querySelector("p")?.textContent;
    expect(shown()).toBe("");
    await sockets.live.say({ type: "together" });
    await settleUntil(() => shown() === "Fire TV");
  });

  /** Cast's menu, opened, as far as its devices' names. */
  function Opened(): JSX.Element {
    const open = useDevicesOpen(connected, false);
    return (
      <p>{open.state === "loaded" ? open.value.map((each) => each.name).join(", ") : open.state}</p>
    );
  }
});
