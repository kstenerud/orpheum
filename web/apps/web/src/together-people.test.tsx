// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { RosterMember } from "@orpheum/sdk";
import { afterEach, describe, expect, it } from "vitest";

import type { SessionDetails } from "./hosted-details.ts";
import { personColourOf } from "./person-chip.tsx";
import { click, mount, servedBy, type Mounted } from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { HostsSessionPanel } from "./together-people.tsx";
import type { SessionState } from "./together-state.ts";
import type { VoiceInUse } from "./use-voice.ts";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

const details = {
  sessionId: 1,
  members: [
    { id: 1, name: "Karl", isHost: true },
    { id: 5, name: "Gran", isHost: false, hostNote: "Mum" },
  ],
  links: [
    {
      id: 4,
      rights: { canPlayPause: true, canSeek: false },
      hostNote: "Grandma",
      joinOrder: 4,
      createdAt: Date.now(),
    },
  ],
  nextRights: { canPlayPause: false, canSeek: false },
} as unknown as SessionDetails;

const actions = {
  details,
  run: () => undefined,
  onChanged: () => undefined,
  onIssued: () => undefined,
};

const roster = [
  { id: 1, name: "Karl", joinOrder: 0, isHost: true, devices: [] },
  { id: 5, name: "Gran", joinOrder: 3, isHost: false, devices: [] },
] as const satisfies readonly RosterMember[];

/** Voice in the session, as far as a row's slider reads and sets it. */
const voice = {
  credential: "host-credential",
  voice: { setPartnerGain: () => undefined },
  snapshot: { partnerGains: {} },
  tap: { isWaiting: false, play: () => undefined },
} as unknown as VoiceInUse;

/** The session as its one store has it, Gran talking now (D742 §1). */
const granTalking = {
  people: [
    { memberId: 1, name: "Karl", isHost: true, isYou: true, joinOrder: 0, isTalking: false },
    { memberId: 5, name: "Gran", isHost: false, isYou: false, joinOrder: 3, isTalking: true },
  ],
} as unknown as SessionState;

/** Each row's chip of the host's panel, in the list's order. */
function chips(on: Mounted): HTMLElement[] {
  return [...on.container.querySelectorAll<HTMLElement>(".session-panel__person .person-chip")];
}

/** What each row of the host's panel says: its name, then what is said of them. */
function rows(on: Mounted): string[] {
  return [...on.container.querySelectorAll(".session-panel__person")].map(
    (row) =>
      `${row.querySelector(".person-row__name")?.textContent ?? ""} | ${
        row.querySelector(".person-row__detail")?.textContent ?? ""
      }`,
  );
}

describe("the host's list of people, each with their chip (D740 §2)", () => {
  it("colours a member by the join order the roster gives, and draws a waiting link's person dashed in the colour its link keeps for them (D742 §2)", async () => {
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} roster={roster} />, servedBy({})),
    );

    const [you, gran, grandma] = chips(mounted);
    expect(you?.dataset["colour"]).toBe(String(personColourOf(0)));
    expect(gran?.dataset["colour"]).toBe(String(personColourOf(3)));
    expect(gran?.hasAttribute("data-invited")).toBe(false);
    expect(grandma?.hasAttribute("data-invited")).toBe(true);
    expect(grandma?.dataset["colour"]).toBe(String(personColourOf(4)));
    // Two whose names start alike: two letters each.
    expect([gran?.textContent, grandma?.textContent]).toEqual(["Gr", "Gr"]);
  });

  it("draws a member uncoloured until the roster is known", async () => {
    mounted = await mount(withServices(<HostsSessionPanel {...actions} />, servedBy({})));

    expect(chips(mounted)[1]?.hasAttribute("data-colour")).toBe(false);
  });
});

describe("the session's panel as its host has it (D740's slice 6)", () => {
  it("puts you, the host, first, then each member and each link not used yet", async () => {
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} roster={roster} />, servedBy({})),
    );

    expect(rows(mounted)).toEqual([
      "You | Host",
      "Gran (Mum) | Away",
      "Grandma | Not here yet · link made just now",
    ]);
  });

  it("lights the chip of whoever talks now, and says so under their name (D745 §2)", async () => {
    mounted = await mount(
      withServices(
        <HostsSessionPanel {...actions} roster={roster} session={granTalking} />,
        servedBy({}),
      ),
    );

    const [you, gran] = chips(mounted);
    expect(gran?.hasAttribute("data-talking")).toBe(true);
    expect(you?.hasAttribute("data-talking")).toBe(false);
  });

  it("gives each member a slider for their voice in their row on the page, and none in the player's panel, whose 🔈 holds it (D440 §2)", async () => {
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} voice={voice} />, servedBy({})),
    );
    const onThePage = [...mounted.container.querySelectorAll(".session-panel__voice input")];
    expect(onThePage.map((range) => range.getAttribute("aria-label"))).toEqual(["Gran's voice"]);
    mounted.unmount();

    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} voice={voice} layout="player" />, servedBy({})),
    );
    expect(mounted.container.querySelector(".session-panel__voice")).toBeNull();
  });

  it("opens what is done with a member by the ⋮ in their row", async () => {
    mounted = await mount(withServices(<HostsSessionPanel {...actions} />, servedBy({})));

    await click(document.querySelector('[role="button"][aria-label="Options for Gran"]'));
    expect(document.querySelector("dialog .modal-dialog__head")?.textContent).toContain("Gran");
  });
});
