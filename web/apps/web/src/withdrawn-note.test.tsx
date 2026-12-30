// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import type { JSX } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Banners } from "./banner.tsx";
import {
  buttonNamed,
  buttonWithText,
  click,
  mount,
  servedBy,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";
import { HowToUpdateView } from "./update-page.tsx";
import { snoozeLastsMs } from "./browser-flags.ts";
import { withdrawnSnoozedKey } from "./update.tsx";
import { useWithdrawnNotice } from "./withdrawn-note.tsx";
import type { Update } from "./update-read.ts";

let mounted: Mounted | undefined;

beforeEach(() => {
  localStorage.removeItem(withdrawnSnoozedKey);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-25T09:00:00Z"));
});

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
  vi.useRealTimers();
  localStorage.removeItem(withdrawnSnoozedKey);
});

const backCommand =
  "docker run --rm ghcr.io/kstenerud/orpheum@sha256:abc install-script | sh -s -- --dir /srv/orpheum";

/** A server on v0.3.1, which the publisher withdrew, advising a wait. */
const withdrawn: Update = {
  version: "v0.3.1",
  checkedAtMs: 1_798_000_000_000,
  withdrawn: {
    withdrawnAtMs: 1_798_000_000_000,
    why: "A scan loses watched marks.",
    advice: "wait",
  },
};

/** The banner as the shell draws it, a Banner (D538 §1). */
function WithdrawnNote(props: { readonly isAdmin: boolean }): JSX.Element {
  const notice = useWithdrawnNotice(props.isAdmin);
  return <Banners notices={notice === undefined ? [] : [notice]} />;
}

const banner = "This server's version, v0.3.1, was withdrawn: A scan loses watched marks.";

async function mountNote(isAdmin: boolean, update: Update, heard: Heard[] = []): Promise<Mounted> {
  return await mount(
    withServices(
      <WithdrawnNote isAdmin={isAdmin} />,
      servedBy({ "GET /system/update": [200, update] }, heard),
    ),
  );
}

async function mountPage(update: Update): Promise<Mounted> {
  return await mount(withServices(<HowToUpdateView update={update} />));
}

function withAdvice(
  advice: Partial<NonNullable<Update["withdrawn"]>>,
  more: Partial<Update> = {},
): Update {
  return { ...withdrawn, ...more, withdrawn: { ...withdrawn.withdrawn!, ...advice } };
}

// D852 §2: an admin is told on every page that the server's version was withdrawn, and led to the
// publisher's advice; nobody else sees it, and it is never put away for good.
describe("WithdrawnNote", () => {
  it("shows an admin the version withdrawn and why, a warning Banner leading to Updates and backups", async () => {
    mounted = await mountNote(true, withdrawn);
    expect(mounted.container.textContent).toContain(banner);
    expect(mounted.container.querySelector(".banner--warning")).not.toBeNull();
    expect(mounted.container.querySelector('a[href="/update"]')?.textContent).toBe("What to do");
    expect(buttonWithText(mounted.container, "Remind me tomorrow")).toBeDefined();
    expect(buttonNamed(mounted.container, "Dismiss")).toBeUndefined();
  });

  it("shows anyone but an admin nothing, and asks the server nothing for them", async () => {
    const heard: Heard[] = [];
    mounted = await mountNote(false, withdrawn, heard);
    expect(mounted.container.textContent).toBe("");
    expect(heard).toEqual([]);
  });

  it("is no banner for a version not withdrawn", async () => {
    mounted = await mountNote(true, { version: "v0.3.1", checkedAtMs: 1_798_000_000_000 });
    expect(mounted.container.textContent).toBe("");
  });

  it("snoozed, is hidden in this browser for a day, and then shown again", async () => {
    mounted = await mountNote(true, withdrawn);
    await click(buttonWithText(mounted.container, "Remind me tomorrow"));
    expect(mounted.container.textContent).toBe("");
    mounted.unmount();
    vi.setSystemTime(Date.now() + snoozeLastsMs - 60_000);
    mounted = await mountNote(true, withdrawn);
    expect(mounted.container.textContent).toBe("");
    mounted.unmount();
    vi.setSystemTime(Date.now() + 60_000);
    mounted = await mountNote(true, withdrawn);
    expect(mounted.container.textContent).toContain(banner);
  });

  it("shows another version withdrawn at once, whatever an earlier one's snooze", async () => {
    mounted = await mountNote(true, withdrawn);
    await click(buttonWithText(mounted.container, "Remind me tomorrow"));
    mounted.unmount();
    mounted = await mountNote(true, { ...withdrawn, version: "v0.3.2" });
    expect(mounted.container.textContent).toContain("This server's version, v0.3.2, was withdrawn");
  });
});

// D852 §3–5: Updates and backups gives the publisher's advice, a canned fix, its own words or both,
// and the restore going back needs, as a fact, linked to the install guide's steps.
describe("Updates and backups on a withdrawn version", () => {
  it("says when and why, and the advice to wait with the publisher's own words after it", async () => {
    mounted = await mountPage(withAdvice({ words: "Your marks are safe." }));
    const text = mounted.container.textContent;
    expect(text).toContain("This server's version, v0.3.1, was withdrawn on ");
    expect(text).toContain(": A scan loses watched marks.");
    expect(text).toContain("A fixed version is on its way");
    expect(text).toContain("The Orpheum project says: Your marks are safe.");
  });

  it("gives the publisher's own words alone, with no canned fix", async () => {
    mounted = await mountPage(withAdvice({ advice: "own", words: "Read the release notes." }));
    const text = mounted.container.textContent;
    expect(text).toContain("The Orpheum project says: Read the release notes.");
    expect(text).not.toContain("A fixed version is on its way");
    expect(text).not.toContain("Go back to");
    expect(text).not.toContain("Stop the server");
  });

  it("advises the update to the latest, whose steps follow", async () => {
    mounted = await mountPage(
      withAdvice({ advice: "update" }, { latest: "v0.3.2", command: "docker run x | sh" }),
    );
    expect(mounted.container.textContent).toContain("Update to v0.3.2, as the steps below say.");
    expect(mounted.container.querySelector("pre code")?.textContent).toBe("docker run x | sh");
  });

  it("advises stopping the server until a fix", async () => {
    mounted = await mountPage(withAdvice({ advice: "stop" }));
    expect(mounted.container.textContent).toContain("Stop the server until a fixed version is out");
  });

  it("going back, gives a script install the command and names the copy to restore, and what is lost", async () => {
    mounted = await mountPage(
      withAdvice(
        { advice: "back", back: "v0.3.0", backCommand, backSchema: 90, isRestoreNeeded: true },
        { installRoute: "script", installDirectory: "/srv/orpheum" },
      ),
    );
    const text = mounted.container.textContent;
    expect(text).toContain("Go back to v0.3.0.");
    const commands = [...mounted.container.querySelectorAll("pre code")].map(
      (each) => each.textContent,
    );
    expect(commands).toEqual([backCommand]);
    expect(text).not.toContain("compose file, pin");
    expect(text).toContain("v0.3.0 can't use the database as this version left it");
    expect(text).toContain("pre-migrate-v90.sqlite");
    expect(text).toContain("is lost");
    expect(
      mounted.container.querySelector('a[href$="install.md#if-an-update-broke-it"]'),
    ).not.toBeNull();
  });

  it("going back, gives a compose install the pin and no command, and no restore it does not need", async () => {
    mounted = await mountPage(
      withAdvice(
        { advice: "back", back: "v0.3.0", backCommand, backSchema: 90 },
        { installRoute: "omv" },
      ),
    );
    const text = mounted.container.textContent;
    expect(text).toContain("pin v0.3.0 as the install guide's If an update broke it says");
    expect(mounted.container.querySelector("pre code")).toBeNull();
    expect(text).not.toContain("pre-migrate");
    expect(text).not.toContain("is lost");
  });

  it("going back to a version whose schema is unknown, says the restore may be needed", async () => {
    mounted = await mountPage(
      withAdvice(
        { advice: "back", back: "v0.3.0", isRestoreNeeded: true },
        { installRoute: "docker" },
      ),
    );
    const text = mounted.container.textContent;
    expect(text).toContain("If v0.3.0 does not start because the database needs a newer version");
    expect(text).toContain("is lost");
  });
});
