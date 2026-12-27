// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { createNavigation } from "./navigation.ts";
import { MeContext } from "./signed-in-me.ts";
import { JoinForm } from "./together-join.tsx";
import {
  buttonWithText,
  click,
  enter,
  mount,
  refusal,
  servedBy,
  submit,
  type Heard,
} from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";

describe("joining by a link", () => {
  // The owner, 2026-12-20: "The watch together invite page should have a decline button as well. We
  // can just make it go to [the project's site]." The core's start names it, once (D807 §2, §3).
  it("declines by its Decline, which leaves for exactly the site the core's start named and joins nothing", async () => {
    const services = servedBy({ "POST /together/join/check": [204, undefined] }, []);
    const place = fakePlace("/together");
    let submitted = 0;
    const mounted = await mount(
      withServices(
        <JoinForm
          secret="a-secret"
          onSubmitted={() => {
            submitted += 1;
          }}
          onJoined={() => undefined}
        />,
        {
          ...services,
          navigation: createNavigation(place),
          deadEndSite: "https://orpheum-app.com/",
        },
      ),
    );
    await click(buttonWithText(mounted.container, "Decline"));
    expect(place.left).toEqual(["https://orpheum-app.com/"]);
    expect(submitted).toBe(0);
    mounted.unmount();
  });

  // The owner, 2026-12-23: "some of those redirects end up in a URL that doesn't resolve" (D807 §4).
  it("declines to nowhere where no site was named, as a build that suggests none, and says the page can be closed", async () => {
    const services = servedBy({ "POST /together/join/check": [204, undefined] }, []);
    const place = fakePlace("/together");
    const mounted = await mount(
      withServices(
        <JoinForm secret="a-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
        { ...services, navigation: createNavigation(place) },
      ),
    );
    expect(buttonWithText(mounted.container, "Join")).toBeDefined();
    await click(buttonWithText(mounted.container, "Decline"));
    expect(place.left).toEqual([]);
    expect(mounted.container.textContent).toContain("You can close this page.");
    expect(mounted.container.querySelector("form")).toBeNull();
    mounted.unmount();
  });

  it("tells a guest whose link no longer works to ask for another, in the words every such link is told in (D346, D778 §3)", async () => {
    const services = servedBy(
      {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": refusal(404, "notFound"),
      },
      [],
    );
    const mounted = await mount(
      withServices(
        <JoinForm secret="old-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
        services,
      ),
    );
    await enter(mounted.container.querySelector("input"), "Gran");
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.textContent).toContain(
      "It may have ended or been withdrawn, or the server may be unreachable. Ask whoever sent it for a new one.",
    );
    expect(buttonWithText(mounted.container, "Join")).toBeDefined();
    // The link is what failed, not the name typed: the name is not marked.
    expect(mounted.container.querySelector("input")?.hasAttribute("aria-invalid")).toBe(false);
    mounted.unmount();
  });

  it("marks the name invalid while the server's refusal of it shows, described by the line", async () => {
    const services = servedBy(
      {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": [
          400,
          {
            error: {
              code: "invalidRequest",
              message: "the name; too long",
              detail: { problems: [{ location: "body.name", message: "too long" }] },
            },
          },
        ],
      },
      [],
    );
    const mounted = await mount(
      withServices(
        <JoinForm secret="a-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
        services,
      ),
    );
    const name = mounted.container.querySelector("input");
    await enter(name, "Gran");
    await submit(mounted.container.querySelector("form"));
    const line = mounted.container.querySelector('[role="alert"]');
    expect(line?.textContent).toContain("Your name");
    expect(name?.getAttribute("aria-invalid")).toBe("true");
    expect(name?.getAttribute("aria-describedby")).toBe(line?.id);
    await enter(name, "Granny");
    expect(name?.hasAttribute("aria-invalid")).toBe(false);
    mounted.unmount();
  });
});

describe("joining by a link while signed in", () => {
  const partner = {
    id: 2,
    name: "partner",
    role: "user",
    isAdmin: false,
    rights: Array.of<"browse" | "signOut">("browse", "signOut"),
    canManageAccount: true,
    canHostWatchTogether: false,
    canLinkTrakt: false,
    hasNoLibrary: false,
  } as const;

  // The owner, 2026-12-04: a signed-in person is asked no name; the field filled in from their
  // account came empty when the account loaded after it was focused.
  it("asks no name, says they join as their account's, and Join sends it, asking no GET /me of its own (D478)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together/join/check": [204, undefined],
        "GET /me": [
          200,
          {
            id: 3,
            name: "someone else",
            role: "user",
            isAdmin: false,
            rights: ["browse", "signOut"],
          },
        ],
        "POST /together/join": [
          200,
          { sessionId: 4, memberId: 9, membershipCredential: "new", locator: "l" },
        ],
      },
      heard,
      "token",
    );
    const joined: unknown[] = [];
    const mounted = await mount(
      withServices(
        <MeContext
          value={{
            me: { state: "loaded", value: partner },
            readMeAgain: () => undefined,
            keepMe: () => undefined,
          }}
        >
          <JoinForm
            secret="a-secret"
            onSubmitted={() => undefined}
            onJoined={(membership) => joined.push(membership)}
          />
        </MeContext>,
        services,
      ),
    );
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(mounted.container.textContent).toContain(
      "You'll join as partner, the name the others will see.",
    );
    await submit(mounted.container.querySelector("form"));
    expect(joined).toHaveLength(1);
    expect(heard).toEqual([
      { methodAndPath: "POST /together/join/check", body: { secret: "a-secret" } },
      { methodAndPath: "POST /together/join", body: { secret: "a-secret", name: "partner" } },
    ]);
    mounted.unmount();
  });

  it("while who is signed in is still being read, shows no field and a busy Join that sends nothing", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "POST /together/join/check": [204, undefined] }, heard, "token");
    const mounted = await mount(
      withServices(
        <MeContext
          value={{
            me: { state: "loading" },
            readMeAgain: () => undefined,
            keepMe: () => undefined,
          }}
        >
          <JoinForm secret="a-secret" onSubmitted={() => undefined} onJoined={() => undefined} />
        </MeContext>,
        services,
      ),
    );
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(buttonWithText(mounted.container, "Join")?.getAttribute("aria-busy")).toBe("true");
    await submit(mounted.container.querySelector("form"));
    expect(heard.map((each) => each.methodAndPath)).toEqual(["POST /together/join/check"]);
    mounted.unmount();
  });

  it("tells a refusal of the join in the form's own note, there being no field to mark", async () => {
    const services = servedBy(
      {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": refusal(404, "notFound"),
      },
      [],
      "token",
    );
    const mounted = await mount(
      withServices(
        <MeContext
          value={{
            me: { state: "loaded", value: partner },
            readMeAgain: () => undefined,
            keepMe: () => undefined,
          }}
        >
          <JoinForm secret="a-secret" onSubmitted={() => undefined} onJoined={() => undefined} />
        </MeContext>,
        services,
      ),
    );
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain(
      "It may have ended or been withdrawn, or the server may be unreachable. Ask whoever sent it for a new one.",
    );
    mounted.unmount();
  });
});

describe("a link refused before its form (VQ172(3))", () => {
  // The owner, 2026-10-30, a link used already opened in another browser: "ideally it should tell
  // them right off the bat rather than letting them try to fill out the form uselessly first."
  it("says a link the server would refuse in the form's place, asking only whether it admits", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "POST /together/join/check": refusal(404, "notFound") }, heard);
    const mounted = await mount(
      withServices(
        <JoinForm secret="used-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
        services,
      ),
    );
    expect(mounted.container.querySelector("form")).toBeNull();
    expect(mounted.container.querySelector("input")).toBeNull();
    // Told as the page opens, not for something the person did: polite, not an alert, in the yellow.
    expect(mounted.container.querySelector(".needs-fixing output")?.textContent).toContain(
      "It may have ended or been withdrawn, or the server may be unreachable. Ask whoever sent it for a new one.",
    );
    // Board 39: headed by what happened, not by the join it can no longer be, its sign ringed.
    expect(mounted.container.querySelector("h1")?.textContent).toBe("This link doesn't work");
    expect(mounted.container.querySelector(".credentials-form__sign svg")).not.toBeNull();
    expect(heard).toEqual([
      { methodAndPath: "POST /together/join/check", body: { secret: "used-secret" } },
    ]);
    mounted.unmount();
  });

  it("shows the form once the server says the link admits, and while it is asked shows none", async () => {
    const services = servedBy({ "POST /together/join/check": [204, undefined] }, []);
    const tree = withServices(
      <JoinForm secret="new-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
      services,
    );
    expect(renderToStaticMarkup(tree)).toContain("Checking your invitation");
    expect(renderToStaticMarkup(tree)).not.toContain("<form");
    const mounted = await mount(tree);
    expect(mounted.container.querySelector("form input")).not.toBeNull();
    expect(buttonWithText(mounted.container, "Join")).toBeDefined();
    mounted.unmount();
  });
});

describe("a link whose place is on another device already (D867 §5)", () => {
  it("asks no name but whether to move the place here, and moves it only by Move here", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together/join/check": [200, { isPlaceElsewhere: true }],
        "POST /together/join": [
          200,
          { sessionId: 4, memberId: 9, membershipCredential: "new", locator: "l" },
        ],
      },
      heard,
    );
    const joined: number[] = [];
    const mounted = await mount(
      withServices(
        <JoinForm
          secret="a-secret"
          onSubmitted={() => undefined}
          onJoined={(membership) => {
            joined.push(membership.sessionId);
          }}
        />,
        services,
      ),
    );
    expect(mounted.container.querySelector("input")).toBeNull();
    expect(mounted.container.textContent).toContain(
      "You're in this session on another device. Move your place here?",
    );
    expect(joined).toEqual([]);
    await click(buttonWithText(mounted.container, "Move here"));
    // It sends no name: the place keeps its own (D867 §12).
    expect(heard.at(-1)).toEqual({
      methodAndPath: "POST /together/join",
      body: { secret: "a-secret", shouldMoveHere: true },
    });
    expect(joined).toEqual([4]);
    mounted.unmount();
  });
});

describe("a link of the person's own session (D867 §12)", () => {
  it("says it is their own session in the form's place, and Host from here hosts it here and goes to the session's film (D867 §13)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together/join/check": refusal(409, "ownSession"),
        "GET /me": [
          200,
          {
            id: 1,
            name: "host",
            role: "admin",
            isAdmin: true,
            rights: ["browse", "signOut", "administer"],
          },
        ],
        "GET /me/together": [
          200,
          {
            sessions: [
              { sessionId: 7, memberId: 2, isHost: false },
              { sessionId: 3, memberId: 1, isHost: true, deviceName: "the Mac" },
            ],
          },
        ],
        "POST /together/3/host-here": [200, { sessionId: 3, membershipCredential: "hosted-here" }],
      },
      heard,
      "token",
    );
    const mounted = await mount(
      withServices(
        <JoinForm secret="own-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
        services,
      ),
    );
    expect(mounted.container.querySelector("form")).toBeNull();
    expect(mounted.container.textContent).toContain("This is your own session.");
    expect(heard.map((each) => each.methodAndPath)).not.toContain("POST /together/join");
    await click(buttonWithText(mounted.container, "Host from here"));
    expect(heard.map((each) => each.methodAndPath)).toContain("POST /together/3/host-here");
    expect(window.sessionStorage.getItem("orpheum.together.host")).toContain("hosted-here");
    // Watch Together's old address, which leads a host to their session's film, else home
    expect(services.navigation.route()).toEqual({ screen: "watch-together" });
    mounted.unmount();
  });
});

describe("joining by a link while in another session (D372 §8)", () => {
  it("asks first whether to leave the other, and joins, leaving it, only when told to", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": [
          [
            409,
            {
              error: {
                code: "inAnotherSession",
                message: "a note for developers",
                detail: { hostName: "Karl", isHost: false },
              },
            },
          ],
          [200, { sessionId: 4, memberId: 9, membershipCredential: "new", locator: "l" }],
        ],
      },
      heard,
    );
    const joined: unknown[] = [];
    const mounted = await mount(
      withServices(
        <JoinForm
          secret="new-secret"
          heldCredential="kept-credential"
          onSubmitted={() => undefined}
          onJoined={(membership) => joined.push(membership)}
        />,
        services,
      ),
    );
    await enter(mounted.container.querySelector("input"), "Gran");
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.textContent).toContain("Leave Karl's session to join this one?");
    expect(joined).toEqual([]);
    await click(buttonWithText(asked(mounted.container) ?? mounted.container, "Leave and join"));
    expect(joined).toHaveLength(1);
    const bodies = heard
      .filter((each) => each.methodAndPath === "POST /together/join")
      .map((each) => each.body);
    expect(bodies).toEqual([
      { secret: "new-secret", name: "Gran", heldCredential: "kept-credential" },
      {
        secret: "new-secret",
        name: "Gran",
        heldCredential: "kept-credential",
        shouldLeaveOther: true,
      },
    ]);
    mounted.unmount();
  });

  it("asks a host whether to leave their own session, which ends for everyone, and asks nothing more on Don't join", async () => {
    const services = servedBy(
      {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": [
          409,
          {
            error: {
              code: "inAnotherSession",
              message: "a note for developers",
              detail: { hostName: "Gran", isHost: true },
            },
          },
        ],
      },
      [],
    );
    const mounted = await mount(
      withServices(
        <JoinForm secret="new-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
        services,
      ),
    );
    await enter(mounted.container.querySelector("input"), "Gran");
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.textContent).toContain("Leave your own session to join this one?");
    expect(mounted.container.textContent).toContain("It closes, and your guests are removed.");
    await click(buttonWithText(mounted.container, "Don't join"));
    expect(buttonWithText(mounted.container, "Join")).toBeDefined();
    expect(mounted.container.textContent).not.toContain("Leave your own session");
    mounted.unmount();
  });

  // The owner, 2026-12-24: "Make all destructive confirm dialogs the same component"; for a host,
  // leaving closes their session, its guests removed (D822 §7, D771 §9).
  it("asks in the one confirm, Don't join plain and first, Leave and join red, the host told their session closes and their guests are removed (D822 §7, D771 §9)", async () => {
    const services = servedBy(
      {
        "POST /together/join/check": [204, undefined],
        "POST /together/join": [
          409,
          {
            error: {
              code: "inAnotherSession",
              message: "a note for developers",
              detail: { hostName: "Gran", isHost: true },
            },
          },
        ],
      },
      [],
    );
    const mounted = await mount(
      withServices(
        <JoinForm secret="new-secret" onSubmitted={() => undefined} onJoined={() => undefined} />,
        services,
      ),
    );
    await enter(mounted.container.querySelector("input"), "Gran");
    await submit(mounted.container.querySelector("form"));
    const confirm = asked(mounted.container);
    expect(confirm?.getAttribute("aria-label")).toBe("Leave your own session to join this one?");
    expect(confirm?.querySelector(".irreversible-words")?.textContent).toBe(
      "It closes, and your guests are removed.",
    );
    const choices = [...(confirm?.querySelectorAll("button") ?? [])].map((button) => [
      button.textContent,
      button.className,
    ]);
    expect(choices).toEqual([
      ["Don't join", ""],
      ["Leave and join", "irreversible"],
    ]);
    expect(mounted.container.querySelector("form")?.textContent).not.toContain("Leave and join");
    mounted.unmount();
  });
});

/** The confirm open in container, if one is. */
function asked(container: HTMLElement): HTMLElement | null {
  return container.querySelector<HTMLElement>('dialog[role="alertdialog"]');
}
