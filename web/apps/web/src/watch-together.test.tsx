// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk/together";

import { act, Profiler, type JSX } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { timeText } from "./date-time-text.ts";
import { DebugToolsContext } from "./debug-tools.tsx";
import { i18n } from "./i18n.ts";
import {
  debugPanelIf,
  buttonWithText,
  click,
  enter,
  mount,
  politeNotices,
  refusal,
  servedBy,
  submit,
  unanswered,
  type Heard,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { askedOfWatchingWith, liveAndSession, theSheetsDevices } from "./test-together.ts";
import { LiveProvider } from "./live.tsx";
import { tabStorage } from "./browser-storage.ts";
import { keepMembership } from "./together-storage.ts";
import { filmVolume, setFilmVolume } from "./film-volume.ts";
import { setVoicesBalance, voicesBalance } from "./voices-balance.ts";
import { useMembership } from "./together-membership.ts";
import { SessionVoiceProvider } from "./together-voice.tsx";
import { SessionSheet } from "./session-sheet.tsx";
import { WatchTogetherControls } from "./watch-together.tsx";

/** The session sheet open at Watching with, Watch Together's one place (D752 §4). */
function WatchTogether(): JSX.Element {
  return <SessionSheet section="watchingWith" onClose={() => undefined} />;
}

const karl = { id: 1, name: "Karl", isHost: true };

beforeEach(() => {
  window.sessionStorage.clear();
});

/** This tab hosting session 3. */
function hostSession(): void {
  window.sessionStorage.setItem(
    "orpheum.together.host",
    JSON.stringify({ sessionId: 3, credential: "host-credential" }),
  );
}

/** What a row of the people's list says beside its person's chip (PersonRow): their name. */
function rowWords(row: Element | undefined): string | undefined {
  return row?.querySelector(".person-row__name")?.textContent;
}

/** What a row of the people's list says under the name: where they are, until when a link admits. */
function rowDetail(row: Element | undefined): string | undefined {
  return row?.querySelector(".person-row__detail")?.textContent;
}

/** The row of the session panel's people whose name starts with words. */
function rowStarting(container: Element, words: string): Element | undefined {
  return [...container.querySelectorAll(".session-panel__person")].find(
    (row) => rowWords(row)?.startsWith(words) === true,
  );
}

/** The ⋮ of the row whose name starts with words, which opens its dialog. */
function optionsOf(container: Element, words: string): Element | undefined {
  return (
    rowStarting(container, words)?.querySelector('[role="button"][aria-label^="Options for"]') ??
    undefined
  );
}

describe("the host's Watch Together dialog (D246 §3, §5; D384 §2)", () => {
  it("opens Invite on its who-for field, and closes the link's dialog once someone joins by it", async () => {
    hostSession();
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [
          [200, { sessionId: 3, links: [], members: [karl] }],
          [
            200,
            {
              sessionId: 3,
              links: [
                {
                  id: 4,
                  hostNote: "Grandma",
                  secret: "s3cret",
                  usedByMemberId: 2,
                },
              ],
              members: [karl, { id: 2, name: "Gran", hostNote: "Grandma", isHost: false }],
            },
          ],
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await click(buttonWithText(mounted.container, "Invite someone"));
    const note = mounted.container.querySelector(".watch-together__invite input");
    expect(document.activeElement).toBe(note);
    await enter(note, "Grandma");
    await submit(mounted.container.querySelector(".watch-together__invite form"));
    // Gran joined by it before the host closed it: the details read again say so.
    expect(mounted.container.querySelector(".watch-together__invite")).toBeNull();
    expect(mounted.container.textContent).toContain("Gran");
    mounted.unmount();
  });

  it("draws Invite someone in the place of the session's controls, its heading at its top and Cancel then Make link under it, and the link made with Invite someone else and Done, no dialog over the dialog (D752 §4, D538 §2)", async () => {
    hostSession();
    const heard: Heard[] = [];
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [200, { sessionId: 3, links: [], members: [karl] }],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    const footOf = (): string[] =>
      [...document.querySelectorAll(".watch-together__invite > .cluster button")].map(
        (each) => each.textContent,
      );
    const invite = (): Element | null => document.querySelector(".watch-together__invite");
    await click(buttonWithText(mounted.container, "Invite someone"));
    // In the controls' place, inside Watch Together's dialog: no dialog opened over it.
    expect(document.querySelectorAll("dialog[open]")).toHaveLength(1);
    expect(invite()?.parentElement?.className).toBe("watch-together__controls");
    expect(buttonWithText(document.body, "End session for everyone")).toBeUndefined();
    expect(invite()?.querySelector("h3")?.textContent).toBe("Invite someone to watch with you");
    expect(footOf()).toEqual(["Cancel", "Make link"]);
    await click(buttonWithText(document.body, "Cancel"));
    expect(invite()).toBeNull();
    expect(buttonWithText(document.body, "End session for everyone")).toBeDefined();
    // The focus back on Invite someone, as a dialog gave it back to what opened it (D538 §3).
    expect(document.activeElement?.textContent).toBe("Invite someone");
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/3/links");
    await click(buttonWithText(mounted.container, "Invite someone"));
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await click(buttonWithText(document.body, "Make link"));
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/links");
    expect(footOf()).toEqual(["Invite someone else", "Done"]);
    // The link takes the focus, what pressed Make link gone with the invite.
    expect(document.activeElement?.textContent).toBe("The link for Grandma");
    await click(buttonWithText(document.body, "Invite someone else"));
    expect(invite()?.querySelector("h3")?.textContent).toBe("Invite someone to watch with you");
    await click(buttonWithText(document.body, "Cancel"));
    expect(invite()).toBeNull();
    await click(buttonWithText(mounted.container, "Invite someone"));
    await enter(document.querySelector(".watch-together__invite input"), "a cousin");
    await click(buttonWithText(document.body, "Make link"));
    await click(buttonWithText(document.body, "Done"));
    expect(invite()).toBeNull();
    mounted.unmount();
  });

  it("lists who joined with the host's note, and removes them", async () => {
    hostSession();
    const heard: Heard[] = [];
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [
          [
            200,
            {
              sessionId: 3,
              links: [{ id: 4, hostNote: "Grandma", usedByMemberId: 2 }],
              members: [karl, gran],
            },
          ],
          [200, { sessionId: 3, links: [], members: [karl] }],
        ],
        "POST /together/3/members/2/eject": [204, undefined],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    expect(mounted.container.textContent).toContain("Gran (Grandma)");
    expect(mounted.container.textContent).not.toContain("not used yet");
    // What is done with a person is in a dialog the row opens (D281 §5).
    expect(buttonWithText(mounted.container, "Remove")).toBeUndefined();
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    await click(buttonWithText(mounted.container, "Remove"));
    // Removing someone cannot be undone: it is asked again (D278 §4).
    await click(buttonWithText(mounted.container, "Remove them"));
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/members/2/eject");
    expect(mounted.container.textContent).not.toContain("Gran (Grandma)");
    mounted.unmount();
  });

  it("says until when each waiting link lets its person in (D346)", async () => {
    hostSession();
    const expiresAt = Date.UTC(2026, 9, 26, 21, 40);
    const waiting = { id: 4, hostNote: "Grandma", expiresAtMs: expiresAt };
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [200, { sessionId: 3, links: [waiting], members: [karl] }],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    // Its row says how long ago it was made (D740); its link, shown again, until when it admits.
    await click(optionsOf(mounted.container, "Grandma"));
    await click(buttonWithText(document.body, "Show link"));
    expect(document.querySelector("dialog[open]")?.textContent).toContain(
      timeText(expiresAt, i18n.language),
    );
    mounted.unmount();
  });

  it("says how long ago each waiting link was made, the time moving on as it shows (D740)", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(Date.UTC(2026, 9, 26, 20, 50));
    try {
      hostSession();
      const createdAt = Date.UTC(2026, 9, 26, 20, 40);
      const waiting = { id: 4, hostNote: "Grandma", createdAtMs: createdAt };
      const services = servedBy(
        {
          ...theSheetsDevices,
          "GET /together/3": [200, { sessionId: 3, links: [waiting], members: [karl] }],
        },
        [],
        "token",
      );
      const mounted = await mount(withServices(<WatchTogether />, services));
      expect(rowDetail(rowStarting(mounted.container, "Grandma"))).toBe(
        "Not here yet · link made 10 min ago",
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(rowDetail(rowStarting(mounted.container, "Grandma"))).toBe(
        "Not here yet · link made 11 min ago",
      );
      mounted.unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives a guest a new link for their place, keeping them in until it is used (D311 §5, D312 §3)", async () => {
    hostSession();
    const heard: Heard[] = [];
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [
          [200, { sessionId: 3, links: [], members: [karl, gran] }],
          [
            200,
            {
              sessionId: 3,
              links: [{ id: 5, hostNote: "Grandma" }],
              members: [karl, gran],
            },
          ],
        ],
        "POST /together/3/members/2/links": [
          201,
          { linkId: 5, secret: "efghjkmnpqrstvwxyz0123456789a" },
        ],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    expect(mounted.container.textContent).toContain("Gran stays in until the new link is used.");
    await click(buttonWithText(mounted.container, "New link"));
    // No one is removed: the new link takes Gran's place only once it is used.
    expect(askedOfWatchingWith(heard)).toEqual([
      "GET /together/3",
      "POST /together/3/members/2/links",
      "GET /together/3",
    ]);
    expect(mounted.container.querySelector("output")?.textContent).toBe(
      "http://orpheum.test/t#efghjkmnpqrstvwxyz0123456789a",
    );
    mounted.unmount();
  });

  it("shows the session had back from the server after it drew, started on another device (D267 §2)", async () => {
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [200, { sessionId: 3, links: [], members: [karl] }],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    expect(buttonWithText(mounted.container, "Invite someone")).toBeDefined();
    await act(async () => {
      keepMembership(tabStorage(), "host", { sessionId: 3, credential: "phone-credential" });
      await Promise.resolve();
    });
    expect(mounted.container.textContent).toContain("No one is invited yet.");
    mounted.unmount();
  });

  it("forgets a session the server says is over, asking for it no more, and offers a new one", async () => {
    hostSession();
    const heard: Heard[] = [];
    const services = servedBy(
      { ...theSheetsDevices, "GET /together/3": refusal(404, "notFound") },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    expect(mounted.container.querySelector("output")?.textContent).toBe("That session is over.");
    expect(buttonWithText(mounted.container, "Invite someone")).toBeDefined();
    // Remembered, the session was asked for again at every background check (staging, 2026-10-28).
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    expect(heard.filter((each) => each.methodAndPath === "GET /together/3")).toHaveLength(1);
    mounted.unmount();
  });

  it("shows each link again after a reload, waiting or used, to pass on (D267 §5)", async () => {
    hostSession();
    const discoveryLink = "https://app.example/t#fghjkmnpqrstvwxyz0123456789ab";
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [
          200,
          {
            sessionId: 3,
            links: [
              {
                id: 4,
                hostNote: "Grandma",
                secret: "ghjkmnpqrstvwxyz0123456789abc",
                usedByMemberId: 2,
              },
              { id: 5, hostNote: "a cousin", secret: "hjkmnpqrstvwxyz0123456789abcd" },
              {
                id: 6,
                hostNote: "a friend",
                secret: "fghjkmnpqrstvwxyz0123456789ab",
                link: discoveryLink,
              },
            ],
            members: [karl, gran],
          },
        ],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    await click(buttonWithText(mounted.container, "Show link"));
    expect(mounted.container.querySelector("output")?.textContent).toBe(
      "http://orpheum.test/t#ghjkmnpqrstvwxyz0123456789abc",
    );
    // The link shown in the controls' place until Done brings them back (D752 §4).
    await click(buttonWithText(mounted.container, "Done"));
    await click(optionsOf(mounted.container, "a cousin"));
    await click(buttonWithText(mounted.container, "Show link"));
    expect(mounted.container.querySelector("output")?.textContent).toBe(
      "http://orpheum.test/t#hjkmnpqrstvwxyz0123456789abcd",
    );
    // The link shown in the controls' place until Done brings them back (D752 §4).
    await click(buttonWithText(mounted.container, "Done"));
    // While a discovery has claimed the server, the link it names in the discovery's form is passed on.
    await click(optionsOf(mounted.container, "a friend"));
    await click(buttonWithText(mounted.container, "Show link"));
    expect(mounted.container.querySelector("output")?.textContent).toBe(discoveryLink);
    mounted.unmount();
  });

  it("runs voice and the Voices ↔ Film slider beside the people, which moves the voices and never the film, and each person's voice volume in their ⋮ (D281 §4, D768)", async () => {
    hostSession();
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [200, { sessionId: 3, links: [], members: [karl, gran] }],
      },
      [],
      "token",
    );
    const mounted = await mount(
      withServices(
        <SessionVoiceProvider hosting={{ sessionId: 3, credential: "host-credential" }}>
          <WatchTogether />
        </SessionVoiceProvider>,
        services,
      ),
    );
    expect(mounted.container.querySelector('section[aria-label="Voice"]')).not.toBeNull();
    expect(
      mounted.container.querySelector('.together-voice__talk[aria-label="Talk"]'),
    ).not.toBeNull();
    setFilmVolume(1);
    // In the film's volume's place, Voices at its left end (D768 §1): a third along is toward Voices.
    const balance = mounted.container.querySelector(
      '.voices-balance input[aria-label="Voices ↔ Film"]',
    );
    expect(balance?.closest(".voices-balance")?.textContent).toBe("VoicesFilm");
    await enter(balance, "30");
    expect(voicesBalance()).toBeCloseTo(0.7);
    expect(filmVolume()).toBe(1);
    // No person's volume in their row (D768 §4): it is in their ⋮.
    expect(
      rowStarting(mounted.container, "Gran (Grandma)")?.querySelector("input[type=range]"),
    ).toBeNull();
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    const dialog = mounted.container
      .querySelector(".watch-together__dialog")
      ?.closest<HTMLElement>('dialog[aria-label="Gran"]');
    expect(dialog).not.toBeNull();
    const adjust = dialog?.querySelector<HTMLElement>('section[aria-label="Adjust volume"]');
    if (adjust === null || adjust === undefined) {
      throw new Error("no Adjust volume in Gran's ⋮");
    }
    expect(adjust.querySelector('input[aria-label="Gran\'s voice"]')).not.toBeNull();
    expect(buttonWithText(adjust, "Reset")).toBeDefined();
    // Closed as Escape closes it, the dialog having no cross (D538 §2).
    await act(async () => {
      dialog?.dispatchEvent(new Event("cancel", { cancelable: true }));
      await Promise.resolve();
    });
    expect(mounted.container.querySelector(".watch-together__dialog")).toBeNull();
    setFilmVolume(1);
    setVoicesBalance(0.5);
    mounted.unmount();
  });

  // The voice is handed up through an effect, so the session's page, drawn at once from the details
  // its start handed (D478), had the film's volume alone, and the voice came a frame later, pushing
  // People down (the owner, 2026-11-28). The session starts behind the invite now (D740's slice 5), so
  // its page is first drawn as the link made is done with.
  it("has the host's voice in the session's first frame, connecting, before the voice is handed up", async () => {
    const details = { sessionId: 3, links: [], members: [karl] };
    const services = servedBy(
      {
        ...theSheetsDevices,
        "POST /together": [
          200,
          { sessionId: 3, membershipCredential: "host-credential", isNew: true, details },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
        "GET /together/3": [unanswered],
      },
      [],
      "token",
    );
    const firstFrame: string[] = [];
    /**
     * The tab's host voice as the app holds it, and the page as it stood in the first frame drawn
     * with the session's controls, each frame read as it is committed, before any effect runs.
     */
    function HostingTab(): JSX.Element {
      const membership = useMembership(tabStorage, "host");
      return (
        <SessionVoiceProvider hosting={membership}>
          <Profiler
            id="watch-together"
            onRender={() => {
              const shown = document.body.textContent;
              if (firstFrame.length === 0 && shown.includes("End session for everyone")) {
                firstFrame.push(shown);
              }
            }}
          >
            <WatchTogether />
          </Profiler>
        </SessionVoiceProvider>
      );
    }
    const mounted = await mount(withServices(<HostingTab />, services));
    await click(buttonWithText(document.body, "Invite someone"));
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await submit(document.querySelector(".watch-together__invite form"));
    // Done on the link brings Watching with back, the session's controls in it (D440 §6, D752 §4),
    // the details asked for again never answered, so they draw from those its start gave.
    await click(buttonWithText(document.body, "Done"));
    expect(firstFrame).toHaveLength(1);
    expect(firstFrame[0]).toContain("VoicesFilm");
    expect(firstFrame[0]).toContain("Voice: connecting…");
    mounted.unmount();
  });

  it("keeps each person's voice volume in their ⋮, and no slider in their row (D768 §4, §5)", async () => {
    hostSession();
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        ...theSheetsDevices,
        "GET /together/3": [200, { sessionId: 3, links: [], members: [karl, gran] }],
      },
      [],
      "token",
    );
    const mounted = await mount(
      withServices(
        <SessionVoiceProvider hosting={{ sessionId: 3, credential: "host-credential" }}>
          <WatchTogetherControls onEnded={() => undefined} onInvite={() => undefined} />
        </SessionVoiceProvider>,
        services,
      ),
    );
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    const dialog = mounted.container.querySelector<HTMLElement>('dialog[aria-label="Gran"]');
    expect(dialog?.textContent).toContain("Gran");
    expect(dialog?.querySelector('input[aria-label="Gran\'s voice"]')).not.toBeNull();
    // Nor in their row.
    expect(
      rowStarting(mounted.container, "Gran (Grandma)")?.querySelector("input[type=range]"),
    ).toBeNull();
    mounted.unmount();
  });

  it("says when a role may not host", async () => {
    const services = servedBy(
      { ...theSheetsDevices, "POST /together": refusal(403, "forbidden") },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await click(buttonWithText(mounted.container, "Invite someone"));
    await enter(document.querySelector(".watch-together__invite input"), "Grandma");
    await submit(document.querySelector(".watch-together__invite form"));
    expect(document.querySelector(".watch-together__invite")?.textContent).toContain(
      "Your role may not host Watch Together.",
    );
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    mounted.unmount();
  });

  it("tells a browser that cannot keep in step that it cannot host, offering no start (D250 §7)", async () => {
    const services = {
      ...servedBy({ ...theSheetsDevices }, [], "token"),
      canFollowAGroup: () => false,
    };
    const mounted = await mount(withServices(<WatchTogether />, services));
    // Told as the page opens, not the failure of anything done: politely, in the yellow.
    expect(politeNotices(mounted.container).join(" ")).toContain("update to iOS 17.1 or later");
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
    expect(buttonWithText(mounted.container, "Invite someone")).toBeUndefined();
    expect(document.querySelector(".watch-together__invite form")).toBeNull();
    mounted.unmount();
  });
});

describe("the host's session in the session sheet, live (D364 §11; D752 §4)", () => {
  /**
   * The session sheet of the host of session sessionId, whose film 4, Metropolis, plays for the
   * group; a session of its own for each test, whose details no earlier one has read, so the live
   * connection opens first.
   */
  async function sessionPage(
    heard: Heard[],
    sessionId: number,
    shown: { readonly showsDebugTools?: boolean } = {},
  ): Promise<{
    readonly mounted: Awaited<ReturnType<typeof mount>>;
    readonly services: ReturnType<typeof servedBy>;
    readonly sockets: ReturnType<typeof liveAndSession>;
  }> {
    window.sessionStorage.setItem(
      "orpheum.together.host",
      JSON.stringify({ sessionId, credential: "host-credential" }),
    );
    const services = servedBy(
      {
        ...theSheetsDevices,
        [`GET /together/${String(sessionId)}`]: [
          200,
          {
            sessionId,
            links: [],
            members: [karl],
            fileId: 4,
            titleName: "Metropolis",
            durationMs: 600_000,
          },
        ],
        "POST /me/casts/9/end": [200, { positionMs: 0, isPlaying: false }],
      },
      heard,
      "token",
    );
    const { showsDebugTools = false } = shown;
    const sockets = liveAndSession();
    const mounted = await mount(
      withServices(
        <DebugToolsContext value={debugPanelIf(showsDebugTools)}>
          <LiveProvider>
            <WatchTogether />
          </LiveProvider>
        </DebugToolsContext>,
        { ...services, openTogetherSocket: sockets.openSocket },
      ),
    );
    await sockets.live.accept();
    await sockets.session.accept();
    await sockets.session.say({
      type: "welcome",
      rights: noRight,
      tuning: startingTuning,
      seq: 1,
      memberId: 1,
      deviceId: 7,
      isHost: true,
      group: { state: "paused", positionMs: 61_000, rate: 1, fileId: 4 },
      roster: [],
    });
    return { mounted, services, sockets };
  }

  it("marks the device leading and this one in the Debug drawer, for a host who shows debug tools (R72)", async () => {
    const leading = {
      type: "roster",
      roster: [
        {
          ...karl,
          devices: [
            { id: 7, role: "panel" },
            { id: 9, role: "video", isLeader: true, leadsBecause: "putOn" },
          ],
        },
      ],
    };
    const hidden = await sessionPage([], 33);
    await hidden.sockets.session.say(leading);
    expect(hidden.mounted.container.textContent).not.toContain("▶ leading");
    hidden.mounted.unmount();
    const { mounted, sockets } = await sessionPage([], 34, { showsDebugTools: true });
    await sockets.session.say(leading);
    expect(mounted.container.querySelector(".together-debug")).toBeNull();
    const lines = [
      ...document.querySelectorAll(
        ".debug-drawer .together-debug li, .debug-drawer .together-debug p",
      ),
    ];
    expect(lines.map((line) => line.textContent)).toEqual([
      "Karl: device 7 (panel) · this device",
      "Karl: device 9 (video) · ▶ leading",
      "paused · leader device 9 (Karl) · why putOn · this device 7",
    ]);
    mounted.unmount();
  });

  it("holds Stop casting in the sheet's Playing on while this device casts (D364 §11, D752 §4)", async () => {
    const heard: Heard[] = [];
    const { mounted, sockets } = await sessionPage(heard, 32);
    expect(buttonWithText(mounted.container, "Stop casting")).toBeUndefined();
    await sockets.live.say({
      type: "sending",
      sending: {
        castId: 9,
        receiverDeviceId: 2,
        receiverName: "Fire TV",
        fileId: 0,
        itemName: "",
        durationMs: 0,
        isAccepted: true,
      },
    });
    // In the sheet's Playing on, above the session's Watching with (D752 §4).
    expect(mounted.container.textContent).toContain("Ready on Fire TV.");
    await click(buttonWithText(mounted.container, "Stop casting"));
    // Asked first (D822): its confirm's Stop casting ends it.
    const question = document.querySelector<HTMLElement>('[role="alertdialog"]') ?? document.body;
    await click(buttonWithText(question, "Stop casting"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    mounted.unmount();
  });
});
