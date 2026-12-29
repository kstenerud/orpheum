// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { act } from "react";
import { expect, it } from "vitest";

import { createNavigation } from "./navigation.ts";
import { Register } from "./register.tsx";
import {
  enter,
  fillRequired,
  mount,
  refusal,
  servedBy,
  submit,
  type Heard,
  type Mounted,
} from "./test-dom.tsx";
import { fakePlace, withServices } from "./test-services.tsx";

it("with no link in the address, says so and offers nothing to fill in", async () => {
  const services = { ...servedBy({}, []), navigation: createNavigation(fakePlace("/register")) };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.textContent).toContain("This address has no registration link in it.");
  expect(mounted.container.querySelector("input")).toBeNull();
  expect(mounted.container.querySelector("button")).toBeNull();
  mounted.unmount();
});

it("registers with the link's secret, and leaves it in neither the address nor the history (D218 §1)", async () => {
  const place = fakePlace("/r#23456789abcdefghjkmnpqrstvwxy");
  const heard: Heard[] = [];
  const services = {
    ...servedBy(
      {
        "POST /registration/link": [200, { isInvitation: false, name: "partner" }],
        "POST /registration": [
          201,
          {
            token: "new-token",
            deviceSecret: "phone-secret",
            user: { device: { id: 9, name: "Phone" } },
          },
        ],
      },
      heard,
    ),
    navigation: createNavigation(place),
  };
  const mounted = await mount(withServices(<Register />, services));
  await fillRequired(mounted.container);
  await submit(mounted.container.querySelector("form"));
  mounted.unmount();
  expect(heard.at(-1)).toMatchObject({
    methodAndPath: "POST /registration",
    body: { secret: "23456789abcdefghjkmnpqrstvwxy" },
  });
  expect(services.session.token()).toBe("new-token");
  expect(services.session.deviceProof()).toBe("phone-secret");
  // The answer's user stands for the shell's first read, so the shell does not ask for it (D476).
  expect(services.session.handedUser()).toEqual({ device: { id: 9, name: "Phone" } });
  expect(services.navigation.route()).toEqual({ screen: "home" });
  expect(place.addresses).toEqual(["/"]);
});

it("asks an invitation's person for their own name, and sends it with the password (D246 §2)", async () => {
  const place = fakePlace("/r#9abcdefghjkmnpqrstvwxyz012345");
  const heard: Heard[] = [];
  const services = {
    ...servedBy(
      {
        "POST /registration/link": [200, { isInvitation: true, realm: "home" }],
        "POST /registration": [
          201,
          { token: "new-token", user: { device: { id: 9, name: "Phone" } } },
        ],
      },
      heard,
    ),
    navigation: createNavigation(place),
  };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.textContent).toContain("Make your account");
  // The owner, 2026-12-03: a friend bookmarked the invitation and came back by it; 2026-12-28: an
  // invited person was told neither the household they joined nor that they type it to sign in.
  expect(mounted.container.textContent).toContain(
    'This is your invitation link, which lets you make an account in the household "home". Keep that name: it\'s what you type to reach this server when you sign in.',
  );
  expect(mounted.container.textContent).toContain(
    "Please don't bookmark this page. Once you've created your account and see the main page, you can bookmark safely.",
  );
  const [name, password] = [...mounted.container.querySelectorAll("input")];
  await enter(name, "Gran");
  await enter(password, "secret");
  await submit(mounted.container.querySelector("form"));
  mounted.unmount();
  expect(heard.at(-1)).toMatchObject({
    methodAndPath: "POST /registration",
    body: { secret: "9abcdefghjkmnpqrstvwxyz012345", name: "Gran", password: "secret" },
  });
  // The address left is the server's own, never the link's, so what is bookmarked next works (the
  // owner, 2026-12-04).
  expect(place.addresses).toEqual(["/"]);
});

it("takes a device still signed in that opens the invitation link it was used by to Home, with no page between", async () => {
  const place = fakePlace("/r#abcdefghjkmnpqrstvwxyz0123456");
  const services = {
    ...servedBy({ "POST /registration/link": refusal(410, "linkUsed") }, [], "a-token"),
    navigation: createNavigation(place),
  };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.textContent).not.toContain("You've already registered");
  expect(services.navigation.route()).toEqual({ screen: "home" });
  expect(place.addresses).toEqual(["/"]);
  mounted.unmount();
});

it("still offers a device signed in the form of an invitation not yet used (D218 §2)", async () => {
  const services = {
    ...servedBy({ "POST /registration/link": [200, { isInvitation: true }] }, [], "a-token"),
    navigation: createNavigation(fakePlace("/r#9abcdefghjkmnpqrstvwxyz012345")),
  };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.textContent).toContain("Make your account");
  expect(services.navigation.route()).toEqual({ screen: "register" });
  mounted.unmount();
});

it("says an invitation is to this household where the page knows no name for it", async () => {
  const services = {
    ...servedBy({ "POST /registration/link": [200, { isInvitation: true }] }),
    navigation: createNavigation(fakePlace("/r#9abcdefghjkmnpqrstvwxyz012345")),
  };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.textContent).toContain(
    "This is your invitation link, which lets you make an account in this household.",
  );
  mounted.unmount();
});

it("asks a reset link's person for their new password, and a first registration's for their password (D466)", async () => {
  const headingFor = async (kind: { readonly name: string; readonly isReset: boolean }) => {
    const services = {
      ...servedBy({ "POST /registration/link": [200, { isInvitation: false, ...kind }] }),
      navigation: createNavigation(fakePlace("/r#bcdefghjkmnpqrstvwxyz01234567")),
    };
    const mounted = await mount(withServices(<Register />, services));
    const heading = mounted.container.querySelector("h1")?.textContent;
    mounted.unmount();
    return heading;
  };
  expect(await headingFor({ name: "partner", isReset: true })).toBe("Choose your new password");
  expect(await headingFor({ name: "newcomer", isReset: false })).toBe("Choose your password");
});

it("says as it opens that a link no longer works, and offers nothing to fill in (D466, D778 §3)", async () => {
  const services = {
    ...servedBy({ "POST /registration/link": refusal(404, "notFound") }),
    navigation: createNavigation(fakePlace("/r#cdefghjkmnpqrstvwxyz012345678")),
  };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.querySelector("h1")?.textContent).toBe("This link doesn't work");
  // A link the admin cancelled is refused as one used, replaced or never made is (D466, D776 §6),
  // and told in the words every such link is (D778 §3).
  expect(mounted.container.textContent).toContain(
    "It may have ended or been withdrawn, or the server may be unreachable. Ask whoever sent it for a new one.",
  );
  expect(mounted.container.querySelector("input")).toBeNull();
  expect(mounted.container.querySelector("button")).toBeNull();
  mounted.unmount();
});

it("sends the person whose account the link made to sign in, by two links to the sign-in page", async () => {
  const place = fakePlace("/r#abcdefghjkmnpqrstvwxyz0123456");
  const services = {
    ...servedBy({ "POST /registration/link": refusal(410, "linkUsed") }),
    navigation: createNavigation(place),
  };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.querySelector("h1")?.textContent).toBe("You've already registered");
  expect(mounted.container.querySelector("p")?.textContent).toBe(
    "Sign in. If you bookmarked this page, bookmark the sign-in page instead.",
  );
  expect(mounted.container.textContent).not.toContain("This link does not work");
  const links = [...mounted.container.querySelectorAll("a")];
  expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
    ["Sign in", "/"],
    ["sign-in page", "/"],
  ]);
  expect(mounted.container.querySelector("input")).toBeNull();
  expect(mounted.container.querySelector("button")).toBeNull();
  act(() => {
    links[0]?.click();
  });
  expect(place.addresses.at(-1)).toBe("/");
  mounted.unmount();
});

it("still offers the form when the link could not be read for another reason", async () => {
  const services = {
    ...servedBy({ "POST /registration/link": refusal(503, "unavailable") }),
    navigation: createNavigation(fakePlace("/r#bcdefghjkmnpqrstvwxyz01234567")),
  };
  const mounted = await mount(withServices(<Register />, services));
  expect(mounted.container.querySelector("h1")?.textContent).toBe("Choose your password");
  expect(mounted.container.querySelectorAll("input")).toHaveLength(1);
  mounted.unmount();
});

/** The registration page for an invitation whose name is taken, with its two fields. */
async function registeringATakenName(): Promise<
  readonly [Mounted, ...(HTMLInputElement | undefined)[]]
> {
  const services = {
    ...servedBy({
      "POST /registration/link": [200, { isInvitation: true }],
      "POST /registration": refusal(409, "conflict"),
    }),
    navigation: createNavigation(fakePlace("/r#9abcdefghjkmnpqrstvwxyz012345")),
  };
  const mounted = await mount(withServices(<Register />, services));
  return [mounted, ...mounted.container.querySelectorAll("input")];
}

it("marks the name invalid while a name taken shows, described by the line", async () => {
  const [mounted, name, password] = await registeringATakenName();
  await enter(name, "Gran");
  await enter(password, "secret");
  await submit(mounted.container.querySelector("form"));
  const line = mounted.container.querySelector('[role="alert"]');
  expect(line?.textContent).toContain("already has that name");
  expect(name?.getAttribute("aria-invalid")).toBe("true");
  expect(name?.getAttribute("aria-describedby")).toBe(`${name?.id ?? ""}-hint ${line?.id ?? ""}`);
  expect(password?.hasAttribute("aria-invalid")).toBe(false);
  mounted.unmount();
});

it("asks for the password once, a new one, and says at its field when it is missing (D538)", async () => {
  const heard: Heard[] = [];
  const services = {
    ...servedBy(
      { "POST /registration/link": [200, { isInvitation: false, name: "partner" }] },
      heard,
    ),
    navigation: createNavigation(fakePlace("/r#bcdefghjkmnpqrstvwxyz01234567")),
  };
  const mounted = await mount(withServices(<Register />, services));
  const passwords = mounted.container.querySelectorAll('input[type="password"]');
  expect(passwords).toHaveLength(1);
  expect(passwords[0]?.getAttribute("autocomplete")).toBe("new-password");
  expect(mounted.container.textContent).not.toContain("same password");
  await submit(mounted.container.querySelector("form"));
  expect(heard.some((each) => each.methodAndPath === "POST /registration")).toBe(false);
  expect(mounted.container.textContent).toContain("Enter password");
  expect(passwords[0]?.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(passwords[0]);
  expect(mounted.container.querySelector('button[type="submit"]')?.hasAttribute("disabled")).toBe(
    false,
  );
  mounted.unmount();
});
