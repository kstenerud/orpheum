// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { tabStorage } from "./browser-storage.ts";
import { LiveProvider } from "./live.tsx";
import { sending } from "./test-castee.tsx";
import {
  buttonWithText,
  click,
  fire,
  mount,
  servedBy,
  settleUntil,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { fakeTogetherServer } from "./test-together.ts";
import { PlayActions } from "./title-starts.tsx";
import { CanStartTogetherContext } from "./together-can-start.ts";
import { keepMembership } from "./together-storage.ts";

/** The session a start makes, as POST /together and GET /together/7 answer it. */
const hosted = {
  sessionId: 7,
  nextRights: { canPlayPause: true, canSeek: true },
  links: [],
  members: [{ id: 2, name: "owner", isHost: true, devices: [] }],
  fileId: 0,
};

describe("the starts on a title's page (D722 §7)", () => {
  let mounted: Mounted | undefined;
  afterEach(() => {
    mounted?.unmount();
    mounted = undefined;
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  /** A title's starts on a page whose live connection has opened, for one who may host or not. */
  async function starts(
    how: { readonly canStart?: boolean; readonly resumeMs?: number } = {},
  ): Promise<ReturnType<typeof fakeTogetherServer>> {
    const server = fakeTogetherServer();
    const services = servedBy(
      {
        "GET /me/devices": [200, { devices: [] }],
        "GET /me/together": [200, { sessions: [] }],
        "POST /together": [
          201,
          { sessionId: 7, membershipCredential: "host-credential", isNew: true, details: hosted },
        ],
        "GET /together/7": [200, hosted],
      },
      [],
      "token",
    );
    mounted = await mount(
      withServices(
        <LiveProvider>
          <CanStartTogetherContext value={how.canStart ?? true}>
            <PlayActions fileId={4} itemId={2} resumeMs={how.resumeMs ?? 0} />
          </CanStartTogetherContext>
        </LiveProvider>,
        { ...services, openTogetherSocket: server.openSocket },
      ),
    );
    await server.accept();
    await server.say({ type: "devices", deviceIds: [1] });
    return server;
  }

  /** The words of the row's links and buttons, in their order. */
  const words = (): string[] =>
    [...(mounted?.container.querySelectorAll(":scope > a, :scope > button") ?? [])].map((each) =>
      each.textContent.trim(),
    );

  const openDialog = (): HTMLDialogElement | null =>
    document.querySelector<HTMLDialogElement>("dialog[open]");

  it("offers Play, then a cast and a session to start, while neither is on", async () => {
    await starts();
    expect(words()).toEqual(["Play", "Play on…", "Watch together"]);
  });

  it("offers Resume with the point and Start over where its person stopped partway, the starts after them", async () => {
    await starts({ resumeMs: 61_000 });
    expect(words()).toEqual(["Resume from 1:01", "Start over", "Play on…", "Watch together"]);
  });

  it("offers no session to start to one who may not host", async () => {
    await starts({ canStart: false });
    expect(words()).toEqual(["Play", "Play on…"]);
  });

  it("says on Play the device a cast plays on, with no other cast to start, while a receiver has taken one", async () => {
    const server = await starts({ resumeMs: 61_000 });
    await server.say({ type: "sending", sending });
    await settleUntil(() => words()[0] !== "Resume from 1:01");
    expect(words()).toEqual(["Play on Fire TV", "Start over", "Watch together"]);
  });

  it("says Watch together on Play, with no session to start, while this tab hosts one", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    await starts();
    expect(words()).toEqual(["Watch together", "Play on…"]);
    expect(mounted?.container.querySelector("a.title__play")?.textContent.trim()).toBe(
      "Watch together",
    );
  });

  it("says both on Play, with nothing to start, while a hosted session is cast", async () => {
    keepMembership(tabStorage(), "host", { sessionId: 7, credential: "host-credential" });
    const server = await starts();
    await server.say({ type: "sending", sending });
    await settleUntil(() => words().length === 1);
    expect(words()).toEqual(["Watch together on Fire TV"]);
  });

  it("opens the devices by Play on…, and the session's dialog by Watch together", async () => {
    await starts();
    await click(buttonWithText(mounted?.container ?? document.body, "Play on…"));
    await settleUntil(() => openDialog() !== null);
    expect(openDialog()?.getAttribute("aria-label")).toBe("Cast");
    openDialog()?.close();
    await settleUntil(() => openDialog() === null);
    await click(buttonWithText(mounted?.container ?? document.body, "Watch together"));
    await settleUntil(() => openDialog() !== null);
    expect(openDialog()?.getAttribute("aria-label")).toBe("Watch Together");
  });

  /** Closes the dialog open, as Escape does. */
  async function closeTheDialog(): Promise<void> {
    await fire(openDialog(), new Event("cancel", { cancelable: true }));
    await settleUntil(() => openDialog() === null);
  }

  it("keeps the devices open over a cast asked of one, its start gone only once they close", async () => {
    const server = await starts();
    await click(buttonWithText(mounted?.container ?? document.body, "Play on…"));
    await settleUntil(() => openDialog() !== null);
    await server.say({ type: "sending", sending: { ...sending, isAccepted: false } });
    expect(openDialog()?.getAttribute("aria-label")).toBe("Cast");
    expect(words()).toContain("Play on…");
    await closeTheDialog();
    expect(words()).toEqual(["Play", "Watch together"]);
  });

  it("keeps the session's dialog open over a session started in it, its start gone only once it closes", async () => {
    await starts();
    await click(buttonWithText(mounted?.container ?? document.body, "Watch together"));
    await settleUntil(
      () => buttonWithText(openDialog() ?? document.body, "Start a session") !== undefined,
    );
    await click(buttonWithText(openDialog() ?? document.body, "Start a session"));
    await settleUntil(() => words()[0] === "Watch together");
    expect(openDialog()?.getAttribute("aria-label")).toBe("Watch Together");
    expect(words()).toEqual(["Watch together", "Play on…", "Watch together"]);
    await closeTheDialog();
    expect(words()).toEqual(["Watch together", "Play on…"]);
  });
});
