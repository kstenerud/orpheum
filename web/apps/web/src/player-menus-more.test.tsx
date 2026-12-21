// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act, type JSX } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { QualityChoices } from "./data-cap-choices.tsx";
import { DataCaps, deviceDataCaps, limitedKbpsKey } from "./data-cap.ts";
import { DebugToolsContext } from "./debug-tools.tsx";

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
  currentPlaces,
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

/** ⁝ over a film on the core's default rungs, the drawing this file's afterEach unmounts. */
async function drawnLadder(services = testServices()): Promise<Mounted> {
  mounted = await drawnOnTheLadder(services);
  return mounted;
}

describe("⁝'s data use (D488, D769)", () => {
  afterEach(() => {
    unlimitedHere();
  });

  it("lists, under On limited networks, Automatic, then one choice per rung the film is offered, highest first, in GB per hour, and never the original (R72)", async () => {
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
    // The original is a debug tool, in the Debug drawer: neither ⁝'s nor Quality's (R72).
    expect(places(mounted)).not.toContain("Play the original file");
    await choosing(mounted, "Quality: Automatic›");
    const perHour = ["2.7", "1.4", "0.9", "0.6", "0.4", "0.2"].map((gb) => `${gb} GB per hour`);
    expect(places(mounted)).toEqual(expect.arrayContaining(["‹Quality", "Automatic", ...perHour]));
    const listed = places(mounted);
    expect(listed.slice(listed.indexOf("‹Quality"))).toEqual([
      "‹Quality",
      "On limited networks",
      "Automatic",
      ...perHour,
      "This network is limited",
    ]);
    // The person's quality for limited networks is Data saver's until chosen (D769).
    expect(currentPlaces(mounted)).toEqual(["0.6 GB per hour"]);
    await choosing(mounted, "0.4 GB per hour");
    expect(window.localStorage.getItem(limitedKbpsKey)).toBe("796");
    await opened(mounted, "Settings");
    // An unlimited network plays with no cap, whatever the quality for limited ones.
    await choosing(mounted, "Quality: Automatic›");
    expect(currentPlaces(mounted)).toEqual(["0.4 GB per hour"]);
    // A capped device plays a rung, never the film's own file (the owner, 2026-11-14).
    expect(places(mounted)).not.toContain("Play the original file");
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
    mounted = await mount(
      withInputLayer(
        <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
          <PlayerMenusContext value={ways}>
            <PlayerMenus
              videoRef={videoOnTheLadder(ladder)}
              shown={everyMenu}
              onOpenChange={() => undefined}
            />
          </PlayerMenusContext>
        </PlayerTracksContext>,
      ),
    );
    await opened(mounted, "Settings");
    await choosing(mounted, "Quality: Automatic›");
    const listed = places(mounted);
    expect(
      listed.slice(listed.indexOf("Automatic") + 1, listed.indexOf("This network is limited")),
    ).toEqual([
      "2160p · 2.7 GB per hour",
      "1080p · 0.9 GB per hour",
      "720p · 0.6 GB per hour",
      "360p · 0.2 GB per hour",
    ]);
    await choosing(mounted, "1080p · 0.9 GB per hour");
    expect(window.localStorage.getItem(limitedKbpsKey)).toBe("2100");
    // The lower of the two alike, chosen elsewhere, is the one row marked.
    act(() => {
      deviceDataCaps().choose(2096);
    });
    await opened(mounted, "Settings");
    await choosing(mounted, "Quality: Automatic›");
    expect(currentPlaces(mounted)).toEqual(["1080p · 0.9 GB per hour"]);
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
    await choosing(mounted, "Quality: Automatic›");
    expect(places(mounted)).not.toContain("Play the original file");
    await fire(
      buttonWithText(panel!, "Play the original file"),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(chosen).toEqual(["original"]);
    // Chosen for one playback: no quality is kept by it.
    expect(window.localStorage.getItem(limitedKbpsKey)).toBeNull();
  });

  it("orders ⚙ as the spec does: Quality, then Report a problem, no Start over, the subtitles' timing gone to Subtitles and How it plays to the Debug drawer (R72, D754 §7)", async () => {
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
    expect(at("Quality")).toBe(0);
    expect(at("Subtitle timing")).toBe(-1);
    expect(at("Report a problem")).toBe(1);
    expect(at("Playing:")).toBe(-1);
    expect(panel?.textContent).toContain("Playing: Converted 4.2 Mb/s");
  });

  it("offers nothing while the film plays no ladder, its own file", async () => {
    await drawn(tracksNoting({ subtitles: [], audio: [] }));
    await opened(mounted!, "Settings");
    expect(places(mounted!).filter((place) => place.startsWith("Quality"))).toEqual([]);
  });

  it("plays the person's quality on mobile data and none on Wi-Fi, says why on Quality's row, and follows the device's move (D769 §5, R63)", async () => {
    const connection = new FakeConnection("cellular");
    const { storage } = heldStorage();
    const caps = new DataCaps(storage, connection);
    caps.choose(496);
    mounted = await mount(
      <ListBox isFromItsTop>
        <QualityChoices videoRef={videoOnTheDefaultLadder()} caps={caps} />
      </ListBox>,
    );
    const entry = (): string | null | undefined =>
      mounted?.container.querySelector(".list-box__submenu-entry")?.textContent;
    const heading = (): string | null | undefined =>
      mounted?.container.querySelector(".list-box__submenu-back")?.textContent;
    const current = (): (string | null)[] =>
      [...(mounted?.container.querySelectorAll('[aria-current="true"]') ?? [])].map(
        (place) => place.textContent,
      );
    expect(entry()).toBe("Quality: 0.2 GB per hour · limited network›");
    await fire(
      mounted.container.querySelector(".list-box__submenu-entry"),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(heading()).toBe("‹Quality");
    expect(current()).toEqual(["0.2 GB per hour", "This network is limited"]);
    act(() => {
      connection.moveTo("wifi");
    });
    expect(entry()).toBe("Quality: Automatic›");
    expect(current()).toEqual(["0.2 GB per hour"]);
  });

  it("plays a network the person says is limited, one the core cannot name, by their quality, kept on the device, and says so on Quality's row (D769 §4, R63)", async () => {
    const { storage } = heldStorage();
    const caps = new DataCaps(storage, new FakeConnection("wifi"));
    caps.choose(3096);
    mounted = await mount(
      <ListBox isFromItsTop>
        <QualityChoices videoRef={videoOnTheDefaultLadder()} caps={caps} />
      </ListBox>,
    );
    const entry = (): string | null | undefined =>
      mounted?.container.querySelector(".list-box__submenu-entry")?.textContent;
    expect(entry()).toBe("Quality: Automatic›");
    await fire(
      mounted.container.querySelector(".list-box__submenu-entry"),
      new MouseEvent("click", { bubbles: true }),
    );
    await fire(
      [...mounted.container.querySelectorAll('[role="button"]')].find(
        (button) => button.textContent === "This network is limited",
      ),
      new MouseEvent("click", { bubbles: true }),
    );
    expect(new DataCaps(storage, new FakeConnection("wifi")).isLimited()).toBe(true);
    expect(entry()).toBe("Quality: 1.4 GB per hour · limited network›");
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
    mounted = await mount(
      <ListBox isFromItsTop>
        <QualityChoices videoRef={videoOnTheDefaultLadder()} caps={caps} />
      </ListBox>,
    );
    const entry = (): string | null | undefined =>
      mounted?.container.querySelector(".list-box__submenu-entry")?.textContent;
    const forget = (): Element | undefined =>
      [...(mounted?.container.querySelectorAll('[role="button"]') ?? [])].find(
        (button) => button.textContent === "Remembered for this network · Forget",
      );
    expect(entry()).toBe("Quality: 0.4 GB per hour · limited network›");
    await fire(
      mounted.container.querySelector(".list-box__submenu-entry"),
      new MouseEvent("click", { bubbles: true }),
    );
    await fire(forget(), new MouseEvent("click", { bubbles: true }));
    await caps.written();
    expect(sent).toEqual([{ isNetworkLimited: false }]);
    expect(entry()).toBe("Quality: Automatic›");
    expect(forget()).toBeUndefined();
  });

  it("names the height the film plays at on Quality's row, before the limited network (R63)", async () => {
    const { storage } = heldStorage();
    const caps = new DataCaps(storage, new FakeConnection("wifi"));
    caps.markLimited(true);
    caps.choose(undefined);
    mounted = await mount(
      <ListBox isFromItsTop>
        <QualityChoices videoRef={videoOnTheDefaultLadder()} caps={caps} height={720} />
      </ListBox>,
    );
    expect(mounted.container.querySelector(".list-box__submenu-entry")?.textContent).toBe(
      "Quality: Automatic · 720p · limited network›",
    );
  });

  it("is told the height the film plays at by the page's ways", async () => {
    mounted = await mount(
      withInputLayer(
        <PlayerTracksContext value={tracksNoting({ subtitles: [], audio: [] })}>
          <PlayerMenusContext value={{ ...ways, playingHeight: 1080 }}>
            <PlayerMenus
              videoRef={videoOnTheDefaultLadder()}
              shown={everyMenu}
              onOpenChange={() => undefined}
            />
          </PlayerMenusContext>
        </PlayerTracksContext>,
      ),
    );
    await opened(mounted, "Settings");
    expect(places(mounted)).toContain("Quality: Automatic · 1080p›");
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
    await choosing(mounted, "Quality: Automatic · limited network›");
    const listed = places(mounted);
    // The own picture's 8000 kb/s, its sound's with it, is 3.6 GB an hour.
    expect(listed.slice(listed.indexOf("Automatic"), listed.indexOf("Automatic") + 3)).toEqual([
      "Automatic",
      "3.6 GB per hour",
      "2.7 GB per hour",
    ]);
    await choosing(mounted, "3.6 GB per hour");
    expect(window.localStorage.getItem(limitedKbpsKey)).toBe("8000");
    await opened(mounted, "Settings");
    await choosing(mounted, "Quality: 3.6 GB per hour · limited network›");
    expect(currentPlaces(mounted)).toEqual(["3.6 GB per hour", "This network is limited"]);
    // The file's own 9096 kb/s, every track of it, is over the cap.
    expect(buttonWithText(panel!, "Play the original file")).toBeUndefined();
    act(() => {
      deviceDataCaps().choose(9096);
    });
    expect(buttonWithText(panel!, "Play the original file")).toBeDefined();
  });
});

describe("⁝'s submenus (D490)", () => {
  beforeEach(() => {
    deviceDataCaps().choose(undefined); // no limit: Quality's list opens on Automatic
  });

  afterEach(() => {
    unlimitedHere();
  });

  it("names Quality and its value on one entry, its list taking ⁝'s place at a click, the back row first, on its choice", async () => {
    const on = await drawnLadder();
    await opened(on, "Settings");
    expect(places(on)).toEqual(expect.arrayContaining(["Quality: Automatic›", "Report a problem"]));
    expect(places(on)).not.toContain("Automatic");
    await choosing(on, "Quality: Automatic›");
    expect(places(on)[0]).toBe("‹Quality");
    expect(places(on)).not.toContain("Report a problem");
    expect(focusedText()).toBe("Automatic");
    expect(on.container.querySelector(".list-box__submenu-back")?.getAttribute("aria-label")).toBe(
      "Back to Quality",
    );
    await choosing(on, "‹Quality");
    expect(on.container.querySelector("dialog")).not.toBeNull();
    expect(places(on)).toEqual(expect.arrayContaining(["Quality: Automatic›", "Report a problem"]));
    expect(places(on)).not.toContain("‹Quality");
    expect(focusedText()).toBe("Quality: Automatic›");
  });

  it("takes a TV's keys: OK or Right on the entry opens it, Left or Back in it returns to the entry, ⁝ open", async () => {
    const on = await drawnLadder();
    await opened(on, "Settings");
    const entry = on.container.querySelector<HTMLElement>(".list-box__submenu-entry");
    act(() => {
      entry?.focus();
    });
    await fire(entry, new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(places(on)[0]).toBe("‹Quality");
    expect(focusedText()).toBe("Automatic");
    expect(offered(document.activeElement, "left")).toBe(true);
    expect(places(on)).toContain("Report a problem");
    expect(document.activeElement).toBe(entry);
    expect(offered(entry, "right")).toBe(true);
    expect(focusedText()).toBe("Automatic");
    expect(offered(document.activeElement, "back")).toBe(true);
    expect(on.container.querySelector("dialog")).not.toBeNull();
    expect(places(on)).toContain("Report a problem");
    expect(document.activeElement).toBe(entry);
  });

  // Silk on a Fire TV sends its remote's Back as the browser's, never a key (modal-layer.ts).
  it("returns at the browser's Back, held over ⁝'s own while its list is open", async () => {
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
    await opened(on, "Settings");
    await choosing(on, "Quality: Automatic›");
    expect(holds).toHaveLength(2);
    act(() => {
      holds[1]?.();
    });
    expect(on.container.querySelector("dialog")).not.toBeNull();
    expect(places(on)).toContain("Report a problem");
    expect(focusedText()).toBe("Quality: Automatic›");
  });
});
