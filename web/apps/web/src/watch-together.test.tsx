// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import { noRight, startingTuning } from "@orpheum/sdk";
import { resumes } from "./router.ts";

import { act, Profiler, useState, type JSX } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { timeText } from "./date-time-text.ts";
import { DebugToolsContext } from "./debug-tools.tsx";
import { i18n } from "./i18n.ts";
import {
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
import { liveAndSession } from "./test-together.ts";
import { LiveProvider } from "./live.tsx";
import { tabStorage } from "./browser-storage.ts";
import { keepMembership } from "./together-storage.ts";
import { filmVolume, setFilmVolume } from "./film-volume.ts";
import { useMembership } from "./together-membership.ts";
import { SessionVoiceProvider } from "./together-voice.tsx";
import { TogetherDialog } from "./together-dialog.tsx";
import { WatchTogetherControls } from "./watch-together.tsx";

/** Watch Together's dialog, open over the page, as the tray's sign opens it (D384 §2). */
function WatchTogether(): JSX.Element {
  return <TogetherDialog onClose={() => undefined} />;
}

const karl = { id: 1, name: "Karl", isHost: true };
/** A link's rights, every one (D271 §4, D471 §2). */
const allRights = { canPlayPause: true, canSeek: true, canNext: true };
/** A link's rights with moving the position and the episode withheld. */
const pauseOnly = { canPlayPause: true, canSeek: false, canNext: false };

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
        "GET /together/3": [
          [200, { sessionId: 3, nextRights: allRights, links: [], members: [karl] }],
          [
            200,
            {
              sessionId: 3,
              nextRights: allRights,
              links: [
                {
                  id: 4,
                  rights: allRights,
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
    const note = mounted.container.querySelector(".watch-together__dialog input");
    expect(document.activeElement).toBe(note);
    await enter(note, "Grandma");
    await submit(mounted.container.querySelector(".watch-together__dialog form"));
    // Gran joined by it before the host closed it: the details read again say so.
    expect(mounted.container.querySelector(".watch-together__dialog")).toBeNull();
    expect(mounted.container.textContent).toContain("Gran");
    mounted.unmount();
  });

  it("closes Invite on a press outside it (the owner, 2026-10-29)", async () => {
    hostSession();
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
        ],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await click(buttonWithText(mounted.container, "Invite someone"));
    const dialog = mounted.container.querySelector(".watch-together__dialog")?.closest("dialog");
    expect(dialog).not.toBeNull();
    // On the backdrop: the press reaches the dialog itself, at a point outside its box.
    await act(async () => {
      dialog?.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: -10, clientY: -10 }));
      await Promise.resolve();
    });
    expect(mounted.container.querySelector(".watch-together__dialog")).toBeNull();
    mounted.unmount();
  });

  it("draws Invite someone with its heading at its head and Cancel then Make link at its foot, and the link made with Invite someone else and Done (D538 §2)", async () => {
    hostSession();
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
        ],
        "POST /together/3/links": [201, { linkId: 4, secret: "s3cret" }],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    const footOf = (): string[] =>
      [
        ...document.querySelectorAll(
          "dialog:not([data-replaced]) .modal-dialog__foot :is(button, [role=button])",
        ),
      ].map((each) => each.textContent);
    await click(buttonWithText(mounted.container, "Invite someone"));
    // It replaces the Watch Together dialog it opened from, which waits under it (D538 §3).
    expect(
      document.querySelector("dialog:not([data-replaced]) .modal-dialog__head")?.textContent,
    ).toBe("Invite someone to watch with you");
    expect(footOf()).toEqual(["Cancel", "Make link"]);
    await click(buttonWithText(document.body, "Cancel"));
    expect(document.querySelector(".watch-together__dialog")).toBeNull();
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/3/links");
    await click(buttonWithText(mounted.container, "Invite someone"));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await click(buttonWithText(document.body, "Make link"));
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/links");
    expect(footOf()).toEqual(["Invite someone else", "Done"]);
    await click(buttonWithText(document.body, "Invite someone else"));
    expect(
      document.querySelector("dialog:not([data-replaced]) .modal-dialog__head")?.textContent,
    ).toBe("Invite someone to watch with you");
    await click(buttonWithText(document.body, "Cancel"));
    expect(document.querySelector(".watch-together__dialog")).toBeNull();
    await click(buttonWithText(mounted.container, "Invite someone"));
    await enter(document.querySelector(".watch-together__dialog input"), "a cousin");
    await click(buttonWithText(document.body, "Make link"));
    await click(buttonWithText(document.body, "Done"));
    expect(document.querySelector(".watch-together__dialog")).toBeNull();
    mounted.unmount();
  });

  it("lists who joined with the host's note, and removes them", async () => {
    hostSession();
    const heard: Heard[] = [];
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        "GET /together/3": [
          [
            200,
            {
              sessionId: 3,
              nextRights: allRights,
              links: [{ id: 4, rights: allRights, hostNote: "Grandma", usedByMemberId: 2 }],
              members: [karl, gran],
            },
          ],
          [200, { sessionId: 3, nextRights: allRights, links: [], members: [karl] }],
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
    const waiting = { id: 4, rights: pauseOnly, hostNote: "Grandma", expiresAt };
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          { sessionId: 3, nextRights: allRights, links: [waiting], members: [karl] },
        ],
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
      const waiting = { id: 4, rights: pauseOnly, hostNote: "Grandma", createdAt };
      const services = servedBy(
        {
          "GET /together/3": [
            200,
            { sessionId: 3, nextRights: allRights, links: [waiting], members: [karl] },
          ],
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

  it("names the next or previous episode among what each waiting link gives (D471 §2)", async () => {
    hostSession();
    const links = [
      { id: 4, rights: allRights, hostNote: "Grandma" },
      {
        id: 5,
        rights: { canPlayPause: false, canSeek: false, canNext: true },
        hostNote: "a cousin",
      },
    ];
    const services = servedBy(
      { "GET /together/3": [200, { sessionId: 3, nextRights: allRights, links, members: [karl] }] },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    // What each link gives is said in its dialog, which its row's ⋮ opens.
    await click(optionsOf(mounted.container, "Grandma"));
    expect(document.querySelector("dialog[open]")?.textContent).toContain(
      "may play, pause and move the position; may put on the next or previous episode",
    );
    await click(buttonWithText(document.body, "Done"));
    await click(optionsOf(mounted.container, "a cousin"));
    expect(document.querySelector("dialog[open]")?.textContent).toContain(
      "may put on the next or previous episode",
    );
    mounted.unmount();
  });

  it("gives a guest a new link for their place, keeping them in until it is used (D311 §5, D312 §3)", async () => {
    hostSession();
    const heard: Heard[] = [];
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        "GET /together/3": [
          [200, { sessionId: 3, nextRights: allRights, links: [], members: [karl, gran] }],
          [
            200,
            {
              sessionId: 3,
              nextRights: allRights,
              links: [{ id: 5, rights: allRights, hostNote: "Grandma" }],
              members: [karl, gran],
            },
          ],
        ],
        "POST /together/3/members/2/links": [201, { linkId: 5, secret: "n3w" }],
      },
      heard,
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    expect(mounted.container.textContent).toContain("Gran stays in until the new link is used.");
    await click(buttonWithText(mounted.container, "New link"));
    // No one is removed: the new link takes Gran's place only once it is used.
    expect(heard.map((each) => each.methodAndPath)).toEqual([
      "GET /together/3",
      "POST /together/3/members/2/links",
      "GET /together/3",
    ]);
    expect(mounted.container.querySelector("output")?.textContent).toBe(
      "http://orpheum.test/together#n3w",
    );
    mounted.unmount();
  });

  it("shows the session had back from the server after it drew, started on another device (D267 §2)", async () => {
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          { sessionId: 3, nextRights: allRights, links: [], members: [karl] },
        ],
      },
      [],
      "token",
    );
    const mounted = await mount(withServices(<WatchTogether />, services));
    expect(document.querySelector(".modal-dialog__head")?.textContent).toBe(
      "Invite someone to watch with you",
    );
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
    const services = servedBy({ "GET /together/3": refusal(404, "notFound") }, heard, "token");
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
    const discoveryLink =
      "https://app.example/together#k7xq2.friend-s3cret.Vkdap1RjR0wChd9dvyvKtz2mUTWIOem3dIGy6rEHcIw";
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          {
            sessionId: 3,
            nextRights: allRights,
            links: [
              {
                id: 4,
                rights: allRights,
                hostNote: "Grandma",
                secret: "gran-s3cret",
                usedByMemberId: 2,
              },
              { id: 5, rights: allRights, hostNote: "a cousin", secret: "cousin-s3cret" },
              {
                id: 6,
                rights: allRights,
                hostNote: "a friend",
                secret: "friend-s3cret",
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
      "http://orpheum.test/together#gran-s3cret",
    );
    await click(optionsOf(mounted.container, "a cousin"));
    await click(buttonWithText(mounted.container, "Show link"));
    expect(mounted.container.querySelector("output")?.textContent).toBe(
      "http://orpheum.test/together#cousin-s3cret",
    );
    // While a discovery has claimed the server, the link it names in the discovery's form is passed on.
    await click(optionsOf(mounted.container, "a friend"));
    await click(buttonWithText(mounted.container, "Show link"));
    expect(mounted.container.querySelector("output")?.textContent).toBe(discoveryLink);
    mounted.unmount();
  });

  it("runs voice, each person's voice volume and the film's volume beside the people (D281 §4, §5)", async () => {
    hostSession();
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          { sessionId: 3, nextRights: allRights, links: [], members: [karl, gran] },
        ],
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
    const film = [...mounted.container.querySelectorAll("label")].find((label) =>
      label.textContent.startsWith("Film volume"),
    );
    await enter(film?.querySelector("input"), "30");
    expect(filmVolume()).toBe(0.3);
    // Each person's voice volume in their row, beside their name (D740's slice 6).
    expect(
      rowStarting(mounted.container, "Gran (Grandma)")?.querySelector(
        '.session-panel__voice input[aria-label="Gran\'s voice"]',
      ),
    ).not.toBeNull();
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    const dialog = mounted.container
      .querySelector(".watch-together__dialog")
      ?.closest<HTMLElement>('dialog[aria-label="Gran"]');
    expect(dialog).not.toBeNull();
    // Closed as Escape closes it, the dialog having no cross (D538 §2).
    await act(async () => {
      dialog?.dispatchEvent(new Event("cancel", { cancelable: true }));
      await Promise.resolve();
    });
    expect(mounted.container.querySelector(".watch-together__dialog")).toBeNull();
    setFilmVolume(1);
    mounted.unmount();
  });

  // The voice is handed up through an effect, so the session's page, drawn at once from the details
  // its start handed (D478), had the film's volume alone, and the voice came a frame later, pushing
  // People down (the owner, 2026-11-28). The session starts behind the invite now (D740's slice 5), so
  // its page is first drawn as the link made is done with.
  it("has the host's voice in the session's first frame, connecting, before the voice is handed up", async () => {
    const details = { sessionId: 3, nextRights: allRights, links: [], members: [karl] };
    const services = servedBy(
      {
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
      // Each close opens Watch Together's dialog again, as the host would.
      const [opening, setOpening] = useState(0);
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
            <TogetherDialog
              key={opening}
              onClose={() => {
                setOpening((count) => count + 1);
              }}
            />
          </Profiler>
        </SessionVoiceProvider>
      );
    }
    const mounted = await mount(withServices(<HostingTab />, services));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
    // Done on the link closes the dialog; opened again, it shows the session's controls (D440 §6),
    // the details asked for again never answered, so they draw from those its start gave.
    await click(buttonWithText(document.body, "Done"));
    expect(firstFrame).toHaveLength(1);
    expect(firstFrame[0]).toContain("Film volume");
    expect(firstFrame[0]).toContain("Voice: connecting…");
    mounted.unmount();
  });

  it("drops each person's voice volume from their dialog over the film, whose 🔈 holds it (D440 §2)", async () => {
    hostSession();
    const gran = { id: 2, name: "Gran", hostNote: "Grandma", isHost: false };
    const services = servedBy(
      {
        "GET /together/3": [
          200,
          { sessionId: 3, nextRights: allRights, links: [], members: [karl, gran] },
        ],
      },
      [],
      "token",
    );
    const mounted = await mount(
      withServices(
        <SessionVoiceProvider hosting={{ sessionId: 3, credential: "host-credential" }}>
          <WatchTogetherControls
            onEnded={() => undefined}
            onInvite={() => undefined}
            panelPlace={<div />}
          />
        </SessionVoiceProvider>,
        services,
      ),
    );
    await click(optionsOf(mounted.container, "Gran (Grandma)"));
    const dialog = mounted.container.querySelector<HTMLElement>('dialog[aria-label="Gran"]');
    expect(dialog?.textContent).toContain("Gran");
    expect(dialog?.textContent).not.toContain("Gran's voice");
    // Nor in their row of the player's panel (D740's slice 6).
    expect(mounted.container.querySelector(".session-panel__voice")).toBeNull();
    mounted.unmount();
  });

  it("says when a role may not host", async () => {
    const services = servedBy({ "POST /together": refusal(403, "forbidden") }, [], "token");
    const mounted = await mount(withServices(<WatchTogether />, services));
    await enter(document.querySelector(".watch-together__dialog input"), "Grandma");
    await submit(document.querySelector(".watch-together__dialog form"));
    expect(document.querySelector(".watch-together__dialog")?.textContent).toContain(
      "Your role may not host Watch Together.",
    );
    expect(window.sessionStorage.getItem("orpheum.together.host")).toBeNull();
    mounted.unmount();
  });

  it("tells a browser that cannot keep in step that it cannot host, offering no start (D250 §7)", async () => {
    const services = { ...servedBy({}, [], "token"), canFollowAGroup: () => false };
    const mounted = await mount(withServices(<WatchTogether />, services));
    // Told as the page opens, not the failure of anything done: politely, in the yellow.
    expect(politeNotices(mounted.container).join(" ")).toContain("update to iOS 17.1 or later");
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
    expect(buttonWithText(mounted.container, "Invite someone")).toBeUndefined();
    expect(document.querySelector(".watch-together__dialog form")).toBeNull();
    mounted.unmount();
  });
});

describe("what plays, in the host's Watch Together dialog (D364 §13, §15; D384 §2)", () => {
  /**
   * The session page of the host of session sessionId, whose film 4, Metropolis, plays for the
   * group; a session of its own for each test, whose details no earlier one has read, so the live
   * connection opens first.
   */
  async function sessionPage(
    heard: Heard[],
    sessionId: number,
    shown: { readonly showsDebugTools?: boolean; readonly isOnTheFilmsPage?: boolean } = {},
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
        [`GET /together/${String(sessionId)}`]: [
          200,
          {
            sessionId,
            nextRights: allRights,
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
    const { showsDebugTools = false, isOnTheFilmsPage = false } = shown;
    if (isOnTheFilmsPage) {
      services.navigation.go({ screen: "play", fileId: 4, start: resumes });
    }
    const sockets = liveAndSession();
    const mounted = await mount(
      withServices(
        <DebugToolsContext value={{ isShown: showsDebugTools, onChanged: () => undefined }}>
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

  // The owner, 2026-10-30: "ultimately there is one playback page that everything goes through".
  it("holds the way back to the film, whose Play page holds its controls, and Stop for everyone (D384 §2)", async () => {
    const { mounted, sockets } = await sessionPage([], 31);
    const remote = sockets.session;
    expect(remote.heard[0]).toMatchObject({ credential: "host-credential", role: "panel" });
    expect(mounted.container.querySelector("video")).toBeNull();
    expect(mounted.container.textContent).toContain("Metropolis");
    expect(mounted.container.textContent).not.toContain("1:01 / 10:00");
    expect(
      mounted.container.querySelector(':is(button, [role=button])[aria-label="Play"]'),
    ).toBeNull();
    expect(mounted.container.querySelector('a[href="/play/4"]')?.textContent).toBe(
      "Back to the film",
    );
    // The page's primary action, drawn as the title page's Play: missed as a plain link (2026-10-29).
    expect(mounted.container.querySelector('a[href="/play/4"]')?.className).toBe("title__play");
    await click(buttonWithText(mounted.container, "Stop the film for everyone"));
    expect(remote.heard.at(-1)).toMatchObject({ type: "command", command: "stop" });
    mounted.unmount();
  });

  it("offers neither the way back nor Stop on the film's own Play page, its pause right there (the owner, 2026-11-07)", async () => {
    const { mounted } = await sessionPage([], 36, { isOnTheFilmsPage: true });
    expect(mounted.container.querySelector("#together-plays-heading")?.textContent).toBe(
      "Metropolis",
    );
    expect(mounted.container.querySelector('a[href="/play/4"]')).toBeNull();
    expect(buttonWithText(mounted.container, "Stop the film for everyone")).toBeUndefined();
    mounted.unmount();
  });

  it("holds Stop off, saying it reconnects, while the session's connection is down", async () => {
    const { mounted, sockets } = await sessionPage([], 35);
    await sockets.session.drop();
    const stop = buttonWithText(mounted.container, "Stop the film for everyone");
    expect(stop?.matches(":disabled")).toBe(true);
    expect(mounted.container.textContent).toContain("Reconnecting…");
    const heardBefore = sockets.session.heard.length;
    await click(stop);
    expect(sockets.session.heard).toHaveLength(heardBefore);
    mounted.unmount();
  });

  it("marks the device leading and this one under the people, for a host who shows debug tools", async () => {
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
    const lines = [...mounted.container.querySelectorAll(".together-debug li, .together-debug p")];
    expect(lines.map((line) => line.textContent)).toEqual([
      "Karl: device 7 (panel) · this device",
      "Karl: device 9 (video) · ▶ leading",
      "paused · leader device 9 (Karl) · why putOn · this device 7",
    ]);
    // Folded, at the foot, under End (the owner, 2026-11-07).
    const fold = mounted.container.querySelector<HTMLDetailsElement>("details.together-debug-fold");
    expect(fold?.open).toBe(false);
    const end = buttonWithText(mounted.container, "End session for everyone");
    if (fold === null || end === undefined) {
      throw new Error("no debug fold, or no End");
    }
    expect(end.compareDocumentPosition(fold) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
    mounted.unmount();
  });

  it("holds Stop casting too while this device casts (D364 §11)", async () => {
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
    expect(mounted.container.textContent).toContain("Casting to Fire TV.");
    await click(buttonWithText(mounted.container, "Stop casting"));
    expect(heard.find((each) => each.methodAndPath === "POST /me/casts/9/end")?.body).toEqual({
      reason: "stopped",
    });
    mounted.unmount();
  });
});
