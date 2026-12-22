// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { afterEach, describe, expect, it } from "vitest";

import { BackgroundChangesContext, type Poller } from "./polling.ts";
import { TraktCard } from "./trakt-card.tsx";
import {
  bodyField,
  buttonWithText,
  click,
  mount,
  servedBy,
  settleUntil,
  type Answer,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { forgetEveryAnswer } from "./use-resource.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  forgetEveryAnswer();
});

const attribution = "Orpheum uses Trakt but is not endorsed or certified by Trakt.";

const pending = {
  state: "pending",
  userCode: "ABCD1234",
  verificationUrl: "https://trakt.tv/activate",
  expiresAtMs: Date.UTC(2026, 11, 4, 12, 10),
};

/** The card, its link read as link (several: in turn, the last repeated), and what else the server answers. */
async function cardOf(
  link: Answer | readonly Answer[],
  more: Record<string, Answer> = {},
  heard: Heard[] = [],
): Promise<HTMLElement> {
  mounted = await mount(
    withServices(<TraktCard />, servedBy({ "GET /me/trakt": link, ...more }, heard)),
  );
  const container = mounted.container;
  await settleUntil(() => container.textContent.includes(attribution));
  return container;
}

describe("the Trakt card (D610, stage a)", () => {
  it("offers Link, says what linking sends, and closes with Trakt's attribution", async () => {
    const card = await cardOf([200, { state: "none" }]);
    expect(card.textContent).toContain(
      "Link your own Trakt account, and the films and episodes you play here are sent to it, and what you watched there is marked watched here.",
    );
    expect(buttonWithText(card, "Link Trakt")).toBeDefined();
    expect(card.textContent).toContain(attribution);
    expect(card.textContent).not.toContain("Bring in what I watched before");
  });

  it("shows the code and Trakt's address once started, and Cancel forgets it", async () => {
    const heard: Heard[] = [];
    // As the server does: none until started, then the pending link on every read after.
    const card = await cardOf(
      [
        [200, { state: "none" }],
        [200, pending],
      ],
      { "POST /me/trakt/link": [200, pending], "DELETE /me/trakt/link": [204, undefined] },
      heard,
    );
    await click(buttonWithText(card, "Link Trakt"));
    await settleUntil(() => card.textContent.includes("ABCD1234"));
    const address = card.querySelector<HTMLAnchorElement>('a[href="https://trakt.tv/activate"]');
    expect(address?.textContent).toBe("https://trakt.tv/activate");
    await click(buttonWithText(card, "Cancel"));
    expect(heard.map((each) => each.methodAndPath)).toContain("DELETE /me/trakt/link");
  });

  it("reads a link being made again as its tab comes back, so a refusal at trakt.tv shows", async () => {
    // The background poller never asks here, so only the pending link's own poller can read.
    const neverAsks: Poller = { start: () => () => undefined };
    mounted = await mount(
      withServices(
        <BackgroundChangesContext value={neverAsks}>
          <TraktCard />
        </BackgroundChangesContext>,
        servedBy({
          "GET /me/trakt": [
            [200, pending],
            [200, pending],
            [200, { state: "failed", failure: "denied" }],
          ],
        }),
      ),
    );
    const card = mounted.container;
    await settleUntil(() => card.textContent.includes("ABCD1234"));
    window.dispatchEvent(new Event("focus"));
    await settleUntil(() => !card.textContent.includes("ABCD1234"));
    expect(buttonWithText(card, "Link Trakt")).toBeDefined();
  });

  it("names the linked account, says what is sent and what is not and what is read, and offers Unlink", async () => {
    const card = await cardOf([200, { state: "linked", accountName: "someone" }]);
    expect(card.textContent).toContain("Linked to Trakt as someone.");
    expect(card.textContent).toContain(
      "are sent to Trakt as they start and pause, and as watched each time you finish them here.",
    );
    expect(card.textContent).toContain("what you mark watched by hand");
    expect(card.textContent).toContain(
      "What you watched at Trakt is read from it within the hour, and the films and episodes here that it names are marked watched for you.",
    );
    expect(buttonWithText(card, "Unlink")).toBeDefined();
    expect(buttonWithText(card, "Link Trakt")).toBeUndefined();
  });

  it("says Trakt is off and offers nothing while the admin has it off", async () => {
    const card = await cardOf([200, { state: "off" }]);
    expect(card.textContent).toContain("Trakt is turned off on this server.");
    expect(card.querySelectorAll("button")).toHaveLength(0);
  });

  it.each([
    [{ state: "expired" }, "The code expired"],
    [{ state: "failed", failure: "denied" }, "declined at trakt.tv"],
    [{ state: "failed", failure: "accountLimit" }, "as many connected apps as it may"],
    [{ state: "failed", failure: "trakt" }, "Trakt did not finish the link"],
    [
      { state: "needsLinkingAgain", accountName: "someone" },
      "no longer accepts this server's link to someone",
    ],
  ])("says why a link ended (%o) and offers to start again", async (link, said) => {
    const card = await cardOf([200, link]);
    expect(card.textContent).toContain(said);
    expect(card.querySelectorAll("button").length).toBe(1);
  });

  it("says Trakt refuses this server's app and offers no Link while it does", async () => {
    const card = await cardOf([200, { state: "none", problem: "appRefused" }]);
    expect(card.textContent).toContain("Trakt refuses this server's app");
    expect(buttonWithText(card, "Link Trakt")?.hasAttribute("disabled")).toBe(true);
  });

  it("offers Unlink while Trakt refuses this server's app", async () => {
    const card = await cardOf([
      200,
      { state: "linked", accountName: "someone", problem: "appRefused" },
    ]);
    expect(card.textContent).toContain("Trakt refuses this server's app");
    expect(buttonWithText(card, "Unlink")?.hasAttribute("disabled")).toBe(false);
  });

  it("says Trakt is not answering while the link stays", async () => {
    const card = await cardOf([
      200,
      { state: "linked", accountName: "someone", problem: "notAnswering" },
    ]);
    expect(card.textContent).toContain("Trakt is not answering.");
    expect(card.textContent).toContain("Linked to Trakt as someone.");
  });
});

describe("the offer at linking (D622 §9)", () => {
  const linked = { state: "linked", accountName: "someone" };
  const asked = "Send what you watched here before you linked to Trakt too?";

  it("asks once after linking, and Send it answers yes", async () => {
    const heard: Heard[] = [];
    const card = await cardOf(
      [
        [200, { ...linked, historyOffer: "asked" }],
        [200, { ...linked, historyOffer: "send" }],
      ],
      { "PUT /me/trakt/history-offer": [200, { ...linked, historyOffer: "send" }] },
      heard,
    );
    expect(card.textContent).toContain(asked);
    await click(buttonWithText(card, "Send it"));
    const answer = heard.find((each) => each.methodAndPath === "PUT /me/trakt/history-offer");
    expect(answer === undefined ? undefined : bodyField(answer, "isSend")).toBe(true);
    await settleUntil(() => card.textContent.includes("a little at a time"));
    expect(card.textContent).not.toContain(asked);
  });

  it("answers no with Don't send, then keeps one control that asks again", async () => {
    const heard: Heard[] = [];
    const card = await cardOf(
      [
        [200, { ...linked, historyOffer: "asked" }],
        [200, { ...linked, historyOffer: "declined" }],
      ],
      { "PUT /me/trakt/history-offer": [200, { ...linked, historyOffer: "declined" }] },
      heard,
    );
    await click(buttonWithText(card, "Don't send"));
    const answer = heard.find((each) => each.methodAndPath === "PUT /me/trakt/history-offer");
    expect(answer === undefined ? undefined : bodyField(answer, "isSend")).toBe(false);
    await settleUntil(() => buttonWithText(card, "Send it now") !== undefined);
    expect(card.textContent).not.toContain(asked);
  });

  it("says nothing of it once it is done", async () => {
    const card = await cardOf([200, { ...linked, historyOffer: "done" }]);
    expect(card.textContent).not.toContain(asked);
    expect(buttonWithText(card, "Send it now")).toBeUndefined();
  });
});
