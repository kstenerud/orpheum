// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { problemReportOpenedEvent } from "@orpheum/player/without-hls";
import { act, useState, type JSX } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { DataSaverDialog, DataSaverOption } from "./data-cap-choices.tsx";
import { DataCaps, deviceDataCaps, limitedNetworkCapKbpsKey } from "./data-cap.ts";
import { DebugToolsContext } from "./debug-tools-hooks.ts";

import { ListBox } from "./list-box.tsx";
import type { Navigation } from "./navigation.ts";
import { PlayerDebugTools, PlayerMenus, PlayerMenusContext } from "./player-menus.tsx";
import { buttonWithText, debugPanelIf, fire, mount, type Mounted } from "./test-dom.tsx";
import { FakeConnection, heldStorage, unlimitedHere } from "./test-data-cap.ts";
import { withInputLayer } from "./test-input-layer.tsx";
import { testServices } from "./test-services.tsx";
import {
  tracksNoting,
  ways,
  everyMenu,
  drawnMenus,
  opened,
  places,
  choosing,
  videoOnTheDefaultLadder,
  videoOnTheLadder,
  drawnOnTheLadder,
  focusedText,
  offered,
} from "./test-player-menus.tsx";
import { PlayerTracksContext, type PlayerTracks } from "./player-tracks-context.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The overlay's menus over tracks, the drawing this file's afterEach unmounts. */
async function drawn(tracks: PlayerTracks, told: boolean[] = []): Promise<Mounted> {
  mounted = await drawnMenus(tracks, told);
  return mounted;
}

/** ⚙ over a film on the core's default rungs, the drawing this file's afterEach unmounts. */
async function drawnLadder(services = testServices()): Promise<Mounted> {
  mounted = await drawnOnTheLadder(services);
  return mounted;
}

/** Data saver's pop-up, open: its dialog. */
function dataSaver(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>('dialog[aria-label="Data saver"]');
}

/** Data saver's choices on limited networks, by their words. */
function choices(): string[] {
  return [...(dataSaver()?.querySelectorAll(".checkbox__row") ?? [])].map((row) => row.textContent);
}

/** Data saver's choice now, by its words. */
function chosenNow(): string[] {
  return [...(dataSaver()?.querySelectorAll(".checkbox__row") ?? [])]
    .filter((row) => row.querySelector<HTMLInputElement>("input")?.checked === true)
    .map((row) => row.textContent);
}

/** Chooses Data saver's choice whose words are words. */
async function choosingInDataSaver(words: string): Promise<void> {
  const row = [...(dataSaver()?.querySelectorAll(".checkbox__row") ?? [])].find(
    (each) => each.textContent === words,
  );
  await fire(row?.querySelector("input"), new MouseEvent("click", { bubbles: true }));
}

/** Data saver's switch, This network is limited. */
function limitedSwitch(): HTMLElement | null | undefined {
  return dataSaver()?.querySelector<HTMLElement>('[role="switch"]');
}

/** Data saver's Forget, where the core remembers the network. */
function forget(): Element | undefined {
  return [...(dataSaver()?.querySelectorAll('[role="button"]') ?? [])].find(
    (button) => button.textContent === "Remembered for this network · Forget",
  );
}

/** ⚙'s Data saver row and its pop-up over videoRef, by caps, the drawing afterEach unmounts. */
async function drawnDataSaver(
  caps: DataCaps,
  videoRef = videoOnTheDefaultLadder(),
): Promise<Mounted> {
  function Here(): JSX.Element {
    const [isOpen, setIsOpen] = useState(false);
    return (
      <>
        <ListBox isFromItsTop>
          <DataSaverOption
            videoRef={videoRef}
            caps={caps}
            onOpen={() => {
              setIsOpen(true);
            }}
          />
        </ListBox>
        {isOpen ? (
          <DataSaverDialog
            videoRef={videoRef}
            caps={caps}
            onClose={() => {
              setIsOpen(false);
            }}
          />
        ) : null}
      </>
    );
  }
  mounted = await mount(withInputLayer(<Here />));
  return mounted;
}

/** Data saver's row's words. */
function entry(): string | null | undefined {
  return mounted?.container.querySelector(".list-box li")?.textContent;
}

/** Opens Data saver's pop-up from its row. */
async function openDataSaver(): Promise<void> {
  await fire(
    mounted?.container.querySelector('.list-box [role="button"]'),
    new MouseEvent("click", { bubbles: true }),
  );
}

describe("⚙'s Data saver (D488, D769; the owner, 2026-12-21)", () => {
  afterEach(() => {
    unlimitedHere();
  });

  it("opens, from ⚙, a pop-up listing under On limited networks Automatic, then one choice per rung the film is offered, highest first, in GB per hour, and never the original (R72)", async () => {
    mounted = await mount(
      withInputLayer(
        <DebugToolsContext value={debugPanelIf(true)}>
          <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
            <PlayerMenusContext value={{ ...ways, onOriginalChosen: () => undefined }}>
              <PlayerMenus
                videoRef={videoOnTheDefaultLadder()}
                shown={everyMenu}
                onOpenChange={() => undefined}
              />
            </PlayerMenusContext>
          </PlayerTracksContext>
        </DebugToolsContext>,
      ),
    );
    await opened(mounted, "Settings");
    // The original is a debug tool, in the Debug drawer: neither ⚙'s nor Data saver's (R72).
    expect(places(mounted)).not.toContain("Play the original file");
    await choosing(mounted, "Data saver: Off");
    const perHour = ["2.7", "1.4", "0.9", "0.6", "0.4", "0.2"].map((gb) => `${gb} GB per hour`);
    expect(dataSaver()?.querySelector("legend")?.textContent).toBe("On limited networks");
    expect(choices()).toEqual(["Automatic", ...perHour]);
    expect(dataSaver()?.textContent).not.toContain("Play the original file");
    // The person's quality for limited networks is Data saver's 480p until chosen (D769).
    expect(chosenNow()).toEqual(["0.6 GB per hour"]);
    await choosingInDataSaver("0.4 GB per hour");
    expect(window.localStorage.getItem(limitedNetworkCapKbpsKey)).toBe("796");
    expect(chosenNow()).toEqual(["0.4 GB per hour"]);
    await fire(buttonWithText(dataSaver()!, "Done"), new MouseEvent("click", { bubbles: true }));
    expect(dataSaver()).toBeNull();
    // An unlimited network plays with no cap, whatever the quality for limited ones.
    await opened(mounted, "Settings");
    expect(places(mounted)).toContain("Data saver: Off");
  });

  it("names each rung's height with its GB per hour, and of two rungs that say the same lists one, the higher (D774 §5)", async () => {
    // The film's own 1080p picture at 2100 kb/s and the core's 1080p at 2096 kb/s both use 0.9 GB an hour.
    const ladder = [
      { kbps: 496, height: 360 },
      { kbps: 1296, height: 720 },
      { kbps: 2096, height: 1080 },
      { kbps: 2100, height: 1080 },
      { kbps: 6096, height: 2160 },
    ].map(({ kbps, height }) => ({
      bitrate: kbps * 1500,
      averageBitrate: kbps * 1000,
      uri: `q${String(kbps)}k/stream.m3u8`,
      height,
    }));
    const caps = new DataCaps(heldStorage().storage, new FakeConnection("wifi"));
    await drawnDataSaver(caps, videoOnTheLadder(ladder));
    await openDataSaver();
    expect(choices()).toEqual([
      "Automatic",
      "2160p · 2.7 GB per hour",
      "1080p · 0.9 GB per hour",
      "720p · 0.6 GB per hour",
      "360p · 0.2 GB per hour",
    ]);
    await choosingInDataSaver("1080p · 0.9 GB per hour");
    expect(caps.limitedNetworkCapKbps()).toBe(2100);
    // The lower of the two alike, chosen elsewhere, is the one row marked.
    act(() => {
      caps.choose(2096);
    });
    expect(chosenNow()).toEqual(["1080p · 0.9 GB per hour"]);
  });

  it("says on ⚙'s row the choice its pop-up marks, on a limited network, by its height (the owner, 2026-12-21)", async () => {
    const ladder = [
      { kbps: 496, height: 360 },
      { kbps: 1296, height: 480 },
      { kbps: 2096, height: 1080 },
    ].map(({ kbps, height }) => ({
      bitrate: kbps * 1500,
      averageBitrate: kbps * 1000,
      uri: `q${String(kbps)}k/stream.m3u8`,
      height,
    }));
    const caps = new DataCaps(heldStorage().storage, new FakeConnection("cellular"));
    caps.choose(1296);
    await drawnDataSaver(caps, videoOnTheLadder(ladder));
    expect(entry()).toBe("Data saver: On · 480p");
    await openDataSaver();
    expect(chosenNow()).toEqual(["480p · 0.6 GB per hour"]);
    await choosingInDataSaver("Automatic");
    expect(entry()).toBe("Data saver: On · Automatic");
    expect(chosenNow()).toEqual(["Automatic"]);
  });

  it("offers the original in the Debug drawer only while the person shows debug tools, and plays it for this playback (R72; D538 §10)", async () => {
    const chosen: string[] = [];
    const menus = (panel: HTMLElement | undefined): JSX.Element => (
      <DebugToolsContext value={panel}>
        <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
          <PlayerMenusContext value={{ ...ways, onOriginalChosen: () => chosen.push("original") }}>
            <PlayerMenus
              videoRef={videoOnTheDefaultLadder()}
              shown={everyMenu}
              onOpenChange={() => undefined}
            />
            <PlayerDebugTools />
          </PlayerMenusContext>
        </PlayerTracksContext>
      </DebugToolsContext>
    );
    mounted = await mount(withInputLayer(menus(undefined)));
    expect(buttonWithText(document.body, "Play the original file")).toBeUndefined();
    mounted.unmount();
    const panel = debugPanelIf(true);
    mounted = await mount(withInputLayer(menus(panel)));
    expect(buttonWithText(mounted.container, "Play the original file")).toBeUndefined();
    await opened(mounted, "Settings");
    await choosing(mounted, "Data saver: Off");
    expect(dataSaver()?.textContent).not.toContain("Play the original file");
    await fire(
      buttonWithText(panel!, "Play the original file"),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(chosen).toEqual(["original"]);
    // Chosen for one playback: no quality is kept by it.
    expect(window.localStorage.getItem(limitedNetworkCapKbpsKey)).toBeNull();
  });

  it("orders ⚙ as the spec does: Data saver, then Report a problem, no Start over, the subtitles' timing gone to Subtitles and How it plays to the Debug drawer (R72, D754 §7)", async () => {
    const panel = debugPanelIf(true);
    mounted = await mount(
      withInputLayer(
        <DebugToolsContext value={panel}>
          <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
            <PlayerMenusContext
              value={{ ...ways, playback: { delivery: "converted", qualityKbps: 4200 } }}
            >
              <PlayerMenus
                videoRef={videoOnTheDefaultLadder()}
                shown={everyMenu}
                onOpenChange={() => undefined}
              />
              <PlayerDebugTools />
            </PlayerMenusContext>
          </PlayerTracksContext>
        </DebugToolsContext>,
      ),
    );
    await opened(mounted, "Settings");
    const shown = places(mounted);
    const at = (start: string): number => shown.findIndex((place) => place.startsWith(start));
    expect(at("Start over")).toBe(-1);
    expect(at("Data saver")).toBe(0);
    expect(at("Subtitle timing")).toBe(-1);
    expect(at("Report a problem")).toBe(1);
    expect(at("Playing:")).toBe(-1);
    expect(panel?.textContent).toContain("Playing: Converted 4.2 Mb/s");
  });

  it("marks the moment in the play report as Report a problem opens, once, and still opens it (D898 §4)", async () => {
    const videoRef = videoOnTheDefaultLadder();
    let marks = 0;
    videoRef.current?.addEventListener(problemReportOpenedEvent, () => {
      marks += 1;
    });
    mounted = await mount(
      withInputLayer(
        <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
          <PlayerMenusContext value={ways}>
            <PlayerMenus videoRef={videoRef} shown={everyMenu} onOpenChange={() => undefined} />
          </PlayerMenusContext>
        </PlayerTracksContext>,
      ),
    );
    await opened(mounted, "Settings");
    await choosing(mounted, "Report a problem");
    expect(marks).toBe(1);
    expect(
      mounted.container
        .querySelector('dialog[aria-label="Report a problem"]')
        ?.hasAttribute("open"),
    ).toBe(true);
  });

  it("offers nothing while the film plays no ladder, its own file", async () => {
    await drawn(tracksNoting({ subtitles: [], audio: [] }));
    await opened(mounted!, "Settings");
    expect(places(mounted!).filter((place) => place.startsWith("Data saver"))).toEqual([]);
  });

  it("plays the person's quality on mobile data and none on Wi-Fi, says so on ⚙'s row, and follows the device's move (D769 §5, R63)", async () => {
    const connection = new FakeConnection("cellular");
    const caps = new DataCaps(heldStorage().storage, connection);
    caps.choose(496);
    await drawnDataSaver(caps);
    expect(entry()).toBe("Data saver: On · 0.2 GB per hour");
    await openDataSaver();
    expect(limitedSwitch()?.getAttribute("aria-checked")).toBe("true");
    expect(chosenNow()).toEqual(["0.2 GB per hour"]);
    act(() => {
      connection.moveTo("wifi");
    });
    expect(entry()).toBe("Data saver: Off");
    expect(limitedSwitch()?.getAttribute("aria-checked")).toBe("false");
    expect(chosenNow()).toEqual(["0.2 GB per hour"]);
  });

  it("plays a network the person says is limited, one the core cannot name, by their quality, kept on the device, and says so on ⚙'s row (D769 §4, R63)", async () => {
    const { storage } = heldStorage();
    const caps = new DataCaps(storage, new FakeConnection("wifi"));
    caps.choose(3096);
    await drawnDataSaver(caps);
    expect(entry()).toBe("Data saver: Off");
    await openDataSaver();
    await fire(limitedSwitch(), new MouseEvent("click", { bubbles: true }));
    expect(new DataCaps(storage, new FakeConnection("wifi")).isLimited()).toBe(true);
    expect(entry()).toBe("Data saver: On · 1.4 GB per hour");
    expect(limitedSwitch()?.getAttribute("aria-checked")).toBe("true");
    act(() => {
      caps.choose(496);
      caps.markLimited(false);
    });
    expect(caps.capKbps()).toBeUndefined();
    act(() => {
      caps.markLimited(true);
    });
    expect(caps.capKbps()).toBe(496);
  });

  it("says a network the core remembers as limited, and forgets it for the person at Forget (D769 §3, R63)", async () => {
    const caps = new DataCaps(heldStorage().storage, new FakeConnection("wifi"));
    const sent: unknown[] = [];
    caps.settleWithCore({ limitedNetworkCapKbps: 796, isNetworkLimited: true }, (change) => {
      sent.push(change);
      return Promise.resolve();
    });
    await drawnDataSaver(caps);
    expect(entry()).toBe("Data saver: On · 0.4 GB per hour");
    await openDataSaver();
    await fire(forget(), new MouseEvent("click", { bubbles: true }));
    await caps.written();
    expect(sent).toEqual([{ isNetworkLimited: false }]);
    expect(entry()).toBe("Data saver: Off");
    expect(forget()).toBeUndefined();
  });

  it("lists the film's own picture as one more rung, and offers its original under a cap at or above the file's rate (D491)", async () => {
    const panel = debugPanelIf(true);
    // A limited network, said so on this device, with no limit chosen yet.
    deviceDataCaps().markLimited(true);
    deviceDataCaps().choose(undefined);
    mounted = await mount(
      withInputLayer(
        <DebugToolsContext value={panel}>
          <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
            <PlayerMenusContext
              value={{ ...ways, fileBitRateKbps: 9096, onOriginalChosen: () => undefined }}
            >
              <PlayerMenus
                videoRef={videoOnTheDefaultLadder(8000)}
                shown={everyMenu}
                onOpenChange={() => undefined}
              />
              <PlayerDebugTools />
            </PlayerMenusContext>
          </PlayerTracksContext>
        </DebugToolsContext>,
      ),
    );
    await opened(mounted, "Settings");
    await choosing(mounted, "Data saver: On · Automatic");
    // The own picture's 8000 kb/s, its sound's with it, is 3.6 GB an hour.
    expect(choices().slice(0, 3)).toEqual(["Automatic", "3.6 GB per hour", "2.7 GB per hour"]);
    await choosingInDataSaver("3.6 GB per hour");
    expect(window.localStorage.getItem(limitedNetworkCapKbpsKey)).toBe("8000");
    expect(chosenNow()).toEqual(["3.6 GB per hour"]);
    expect(limitedSwitch()?.getAttribute("aria-checked")).toBe("true");
    // The file's own 9096 kb/s, every track of it, is over the cap.
    expect(buttonWithText(panel!, "Play the original file")).toBeUndefined();
    act(() => {
      deviceDataCaps().choose(9096);
    });
    expect(buttonWithText(panel!, "Play the original file")).toBeDefined();
  });
});

describe("⁝'s submenus (D490)", () => {
  it("names a submenu and its value on one entry, its list taking the menu's place at a click, the back row first, on its choice", async () => {
    const on = await drawnLadder();
    await opened(on, "Audio & subtitles");
    const entryText = places(on).find((place) => place.startsWith("Subtitles"))!;
    expect(entryText).toMatch(/›$/u);
    await choosing(on, entryText);
    expect(places(on)[0]).toBe("‹Subtitles");
    expect(places(on)).not.toContain(entryText);
    expect(on.container.querySelector(".list-box__submenu-back")?.getAttribute("aria-label")).toBe(
      "Back to Subtitles",
    );
    await choosing(on, "‹Subtitles");
    expect(on.container.querySelector("dialog")).not.toBeNull();
    expect(places(on)).toContain(entryText);
    expect(places(on)).not.toContain("‹Subtitles");
    expect(focusedText()).toBe(entryText);
  });

  it("takes a TV's keys: OK or Right on the entry opens it, Left or Back in it returns to the entry, the menu open", async () => {
    const on = await drawnLadder();
    await opened(on, "Audio & subtitles");
    const entry = [...on.container.querySelectorAll<HTMLElement>(".list-box__submenu-entry")].find(
      (each) => each.textContent.startsWith("Subtitles"),
    );
    act(() => {
      entry?.focus();
    });
    await fire(entry, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(places(on)[0]).toBe("‹Subtitles");
    expect(offered(document.activeElement, "left")).toBe(true);
    expect(document.activeElement).toBe(entry);
    expect(offered(entry ?? null, "right")).toBe(true);
    expect(places(on)[0]).toBe("‹Subtitles");
    expect(offered(document.activeElement, "back")).toBe(true);
    expect(on.container.querySelector("dialog")).not.toBeNull();
    expect(document.activeElement).toBe(entry);
  });

  // Silk on a Fire TV sends its remote's Back as the browser's, never a key (modal-layer.ts).
  it("returns at the browser's Back, held over the menu's own while its list is open", async () => {
    const services = testServices();
    const holds: (() => void)[] = [];
    const navigation: Navigation = {
      ...services.navigation,
      holdBack: (onBack) => {
        holds.push(onBack);
        return services.navigation.holdBack(onBack);
      },
    };
    const on = await drawnLadder({ ...services, navigation });
    await opened(on, "Audio & subtitles");
    const entryText = places(on).find((place) => place.startsWith("Subtitles"))!;
    await choosing(on, entryText);
    expect(holds).toHaveLength(2);
    act(() => {
      holds[1]?.();
    });
    expect(on.container.querySelector("dialog")).not.toBeNull();
    expect(focusedText()).toBe(entryText);
  });
});
