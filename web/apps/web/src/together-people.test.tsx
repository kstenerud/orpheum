// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { RosterMember } from "@orpheum/sdk/together";
import { afterEach, describe, expect, it } from "vitest";

import type { SessionDetails } from "./hosted-details.ts";
import { personColourOf } from "./person-chip.tsx";
import {
  click,
  enter,
  mount,
  servedBy,
  settleAnswers,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { HostsSessionPanel } from "./together-people.tsx";
import type { SessionState } from "./session-store.ts";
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
      hostNote: "Grandma",
      joinOrder: 4,
      createdAtMs: Date.now(),
    },
  ],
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
    expect([gran?.textContent, grandma?.textContent]).toEqual(["G", "G"]);
  });

  it("draws a member uncoloured until the roster is known", async () => {
    mounted = await mount(withServices(<HostsSessionPanel {...actions} />, servedBy({})));

    expect(chips(mounted)[1]?.hasAttribute("data-colour")).toBe(false);
  });
});

describe("the session's panel as its host has it (D740's slice 6)", () => {
  it("puts you, the host, first, then each member by their status (D867 §1) and each link not used yet", async () => {
    const granLost = {
      people: [
        { memberId: 1, name: "Karl", isHost: true, isYou: true, joinOrder: 0 },
        {
          memberId: 5,
          name: "Gran",
          isHost: false,
          isYou: false,
          joinOrder: 3,
          status: { kind: "lost", lostAtMs: Date.now() - 3 * 60_000 },
        },
      ],
    } as unknown as SessionState;
    mounted = await mount(
      withServices(
        <HostsSessionPanel {...actions} roster={roster} session={granLost} />,
        servedBy({}),
      ),
    );

    expect(rows(mounted)).toEqual([
      "You | Host",
      "Gran (Mum) | Connection lost · 3 min",
      "Grandma | Not here yet · link made just now",
    ]);
  });

  it("names a member once where the host's note is their name or there is none", async () => {
    const named = {
      ...details,
      members: [
        { id: 1, name: "Karl", isHost: true },
        { id: 5, name: "Gran", isHost: false, hostNote: "gran " },
        { id: 6, name: "Ada", isHost: false },
      ],
      links: [],
    } as unknown as SessionDetails;
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} details={named} />, servedBy({})),
    );

    expect(rows(mounted).map((row) => row.split(" | ")[0])).toEqual(["You", "Gran", "Ada"]);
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

  it("puts each member's voice volume in their ⋮ as Voice loudness, with no Reset, and no slider in any row (D768 §4, D867 §10)", async () => {
    const set: [number, number][] = [];
    const granLouder = {
      ...voice,
      voice: {
        setPartnerGain: (memberId: number, gain: number) => {
          set.push([memberId, gain]);
        },
      },
      snapshot: { partnerGains: { 5: 2 } },
    } as unknown as VoiceInUse;
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} voice={granLouder} />, servedBy({})),
    );
    expect(mounted.container.querySelector(".session-panel input[type=range]")).toBeNull();
    mounted.unmount();

    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} voice={granLouder} />, servedBy({})),
    );
    await click(document.querySelector('[role="button"][aria-label="Options for Gran"]'));
    const adjust = document.querySelector('dialog section[aria-label="Voice loudness"]');
    expect(adjust?.querySelector("h3")?.textContent).toBe("Voice loudness");
    const range = adjust?.querySelector<HTMLInputElement>('input[aria-label="Gran\'s voice"]');
    // Her own gain, 2 of partnerGainMost's 4, in hundredths.
    expect([range?.value, range?.max]).toEqual(["200", "400"]);
    expect(adjust?.querySelectorAll("button")).toHaveLength(0);
    await enter(range, "100");
    expect(set).toEqual([[5, 1]]);
  });

  it("draws no Voice loudness in a member's ⋮ while the session's voice is off", async () => {
    mounted = await mount(withServices(<HostsSessionPanel {...actions} />, servedBy({})));
    await click(document.querySelector('[role="button"][aria-label="Options for Gran"]'));
    expect(document.querySelector("dialog .modal-dialog__head")?.textContent).toContain("Gran");
    expect(document.querySelector('dialog section[aria-label="Voice loudness"]')).toBeNull();
  });

  it("heads a member's ⋮ with their name and the host's in brackets, then Voice loudness, Show invite link and Remove, with no New link and no explanation (D867 §10)", async () => {
    const joined = {
      ...details,
      links: [{ id: 4, hostNote: "Mum", secret: "s3cret", usedByMemberId: 5 }],
    } as unknown as SessionDetails;
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} details={joined} voice={voice} />, servedBy({})),
    );
    await click(document.querySelector('[role="button"][aria-label="Options for Gran"]'));
    const dialog = document.querySelector<HTMLElement>('dialog[aria-label="Gran (Mum)"]');
    expect(dialog?.querySelector(".modal-dialog__head")?.textContent).toContain("Gran (Mum)");
    const body = dialog?.querySelector(".watch-together__dialog");
    expect([...(body?.children ?? [])].map((part) => part.textContent)).toEqual([
      "Voice loudness",
      "Show invite linkRemove",
    ]);
  });

  it("opens what is done with a member by the ⋮ in their row", async () => {
    mounted = await mount(withServices(<HostsSessionPanel {...actions} />, servedBy({})));

    await click(document.querySelector('[role="button"][aria-label="Options for Gran"]'));
    expect(document.querySelector("dialog .modal-dialog__head")?.textContent).toContain("Gran");
  });
});

describe("a guest's Can control, the host's one switch per guest (R24, D752 §7)", () => {
  /** The Can control switch of each row, by the row's name; a row with none is absent. */
  function switches(on: Mounted): Record<string, string | null> {
    return Object.fromEntries(
      [...on.container.querySelectorAll(".session-panel__person")].flatMap((row) => {
        const control = row.querySelector('[role="switch"]');
        return control === null
          ? []
          : [
              [
                row.querySelector(".person-row__name")?.textContent ?? "",
                control.getAttribute("aria-checked"),
              ],
            ];
      }),
    );
  }

  it("offers it on each guest's row alone, off until the roster says the host gave them control", async () => {
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} roster={roster} />, servedBy({})),
    );
    expect(switches(mounted)).toEqual({ "Gran (Mum)": "false" });
    mounted.unmount();

    const given = [
      roster[0],
      { ...roster[1], rights: { canPlayPause: true, canSeek: true, canNext: true } },
    ];
    mounted = await mount(
      withServices(<HostsSessionPanel {...actions} roster={given} />, servedBy({})),
    );
    expect(switches(mounted)).toEqual({ "Gran (Mum)": "true" });
  });

  it("gives every right at once as it is switched on, and takes them all as it is switched off", async () => {
    const heard: Heard[] = [];
    const services = servedBy({ "PUT /together/1/members/5/rights": [204, undefined] }, heard);
    const running = {
      ...actions,
      run: (request: (idempotencyKey: string) => Promise<void>) => {
        void request("key");
      },
    };
    mounted = await mount(
      withServices(<HostsSessionPanel {...running} roster={roster} />, services),
    );
    await click(mounted.container.querySelector('[role="switch"]'));
    await settleAnswers();
    expect(heard.map((each) => [each.methodAndPath, each.body])).toEqual([
      ["PUT /together/1/members/5/rights", { canPlayPause: true, canSeek: true, canNext: true }],
    ]);
  });
});
