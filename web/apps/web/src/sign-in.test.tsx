// @vitest-environment happy-dom
// SPDX-License-Identifier: MPL-2.0

import "./i18n.ts";

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { i18n } from "./i18n.ts";
import { SignIn, SignInForm } from "./sign-in.tsx";
import {
  buttonWithText,
  click,
  enter,
  fillRequired,
  mount,
  refusal,
  servedBy,
  submit,
  unreachable,
  type Answers,
  type Heard,
} from "./test-dom.tsx";
import { withServices } from "./test-services.tsx";

const ignore = (): void => undefined;

/** A server with its admin already made, as most sign-ins meet. */
const setUpAlready: Answers[string] = [200, { isRequired: false }];

/**
 * What the sign-in screen says after the server answers a sign-in with answer: its alert, or the
 * setup it opened on instead, whose explanation is a polite output.
 */
async function problemShownFor(answer: Answers[string]): Promise<string | undefined> {
  const mounted = await mount(
    withServices(<SignIn />, servedBy({ "GET /setup": setUpAlready, "POST /session": answer })),
  );
  await fillRequired(mounted.container);
  await submit(mounted.container.querySelector("form"));
  const shown = mounted.container.querySelector('[role="alert"], output')?.textContent ?? undefined;
  mounted.unmount();
  return shown;
}

describe("sign-in", () => {
  it("names each failure so a person knows what to do", async () => {
    expect(await problemShownFor(refusal(401, "authRequired"))).toBe(
      "The username or password is wrong.",
    );
    expect(await problemShownFor(refusal(429, "rateLimited"))).toContain("Too many failed");
    expect(await problemShownFor(refusal(409, "setupRequired"))).toContain("setup code");
    // Every other refusal is told by its code, as on every other screen.
    expect(await problemShownFor(refusal(503, "migrating"))).toBe(
      "The server is starting up, or updating. It will answer in a moment.",
    );
    expect(await problemShownFor(unreachable)).toContain("could not be reached");
    const markup = renderToStaticMarkup(
      <SignInForm
        name="owner"
        password=""
        isSending={false}
        problem={i18n.t("signIn.noAdminYet")}
        onNameChange={ignore}
        onPasswordChange={ignore}
        onSubmit={ignore}
        onUseCode={ignore}
      />,
    );
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("setup code");
    expect(markup).toContain('autoComplete="current-password"');
  });

  it("says after a name with an @ that the server asks for its own username, not an email address (D738 §4)", async () => {
    const mounted = await mount(
      withServices(
        <SignIn />,
        servedBy({ "GET /setup": setUpAlready, "POST /session": refusal(401, "authRequired") }),
      ),
    );
    await enter(mounted.container.querySelector('input[name="name"]'), "dan@example.com");
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toBe(
      "The username or password is wrong. This server asks for the username its admin gave you, not an email address.",
    );
    mounted.unmount();
  });

  it("says a failure that is neither the server's nor the network's in general words, and writes its cause to the console", async () => {
    const written = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // A 204 is an answer with nothing in it: the SDK has no session and no refusal to read.
    expect(await problemShownFor([204, undefined])).toBe(i18n.t("problem.unknown"));
    const causes = written.mock.calls.map((call): unknown => call.at(-1));
    expect(causes).toHaveLength(1);
    expect(causes[0]).toBeInstanceOf(Error);
    vi.restoreAllMocks();
  });

  it("labels every field and says nothing when nothing went wrong", () => {
    const markup = renderToStaticMarkup(
      <SignInForm
        name=""
        password=""
        isSending={false}
        problem={undefined}
        onNameChange={ignore}
        onPasswordChange={ignore}
        onSubmit={ignore}
        onUseCode={ignore}
      />,
    );
    expect(markup).toContain("<label");
    expect(markup).toContain(">Username<");
    expect(markup).toContain(">Password<");
    expect(markup).not.toContain('role="alert"');
  });

  it("marks the name and password invalid while a wrong one shows, described by the line, until each is edited", async () => {
    const mounted = await mount(
      withServices(
        <SignIn />,
        servedBy({
          "GET /setup": setUpAlready,
          "POST /session": [refusal(401, "authRequired"), refusal(503, "migrating")],
        }),
      ),
    );
    const [name, password] = mounted.container.querySelectorAll("input");
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    const line = mounted.container.querySelector('[role="alert"]');
    expect(name?.getAttribute("aria-invalid")).toBe("true");
    expect(password?.getAttribute("aria-invalid")).toBe("true");
    expect(name?.getAttribute("aria-describedby")).toBe(line?.id);
    expect(password?.getAttribute("aria-describedby")).toBe(line?.id);
    await enter(name, "owner");
    expect(name?.hasAttribute("aria-invalid")).toBe(false);
    expect(name?.hasAttribute("aria-describedby")).toBe(false);
    expect(password?.getAttribute("aria-invalid")).toBe("true");
    mounted.unmount();
  });

  it("marks nothing for a server busy, which is not about what was typed, and takes a wrong one's marks away", async () => {
    const mounted = await mount(
      withServices(
        <SignIn />,
        servedBy({
          "GET /setup": setUpAlready,
          "POST /session": [refusal(401, "authRequired"), refusal(503, "migrating")],
        }),
      ),
    );
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.querySelector('[role="alert"]')?.id).not.toBe("");
    expect(mounted.container.querySelectorAll("[aria-invalid]")).toHaveLength(2);
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain("starting up");
    expect(mounted.container.querySelectorAll("[aria-invalid]")).toHaveLength(0);
    mounted.unmount();
  });

  it("sends nothing with a field empty: says what is missing at the field, and moves focus to it (D538)", async () => {
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(<SignIn />, servedBy({ "GET /setup": setUpAlready }, heard)),
    );
    const [name, password] = mounted.container.querySelectorAll("input");
    await enter(name, "owner");
    await submit(mounted.container.querySelector("form"));
    expect(heard.some((each) => each.methodAndPath === "POST /session")).toBe(false);
    const error = mounted.container.querySelector(".field__error");
    expect(error?.textContent).toBe("Enter password");
    expect(password?.getAttribute("aria-invalid")).toBe("true");
    expect(password?.getAttribute("aria-describedby")).toContain(error?.id);
    expect(name?.hasAttribute("aria-invalid")).toBe(false);
    expect(document.activeElement).toBe(password);
    await enter(password, "secret");
    expect(mounted.container.querySelector(".field__error")).toBeNull();
    mounted.unmount();
  });

  it("keeps the session a sign-in answers with, on the device it names, with the device's secret apart from the token", async () => {
    const services = servedBy({
      "GET /setup": setUpAlready,
      "POST /session": [
        201,
        {
          token: "new-token",
          deviceSecret: "phone-secret",
          user: { device: { id: 9, name: "Phone" } },
        },
      ],
    });
    const mounted = await mount(withServices(<SignIn />, services));
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    mounted.unmount();
    expect(services.session.token()).toBe("new-token");
    expect(services.session.deviceId()).toBe(9);
    expect(services.session.deviceProof()).toBe("phone-secret");
  });
});

describe("setting up a server no one can sign in to yet (A29, A31)", () => {
  it("opens setup when the server needs it, makes the first admin with the code and signs in", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /setup": setUpAlready,
        "POST /session": [
          refusal(409, "setupRequired"),
          [
            201,
            {
              token: "admin-token",
              deviceSecret: "s",
              user: { device: { id: 1, name: "Laptop" } },
            },
          ],
        ],
        "POST /setup": [201, { id: 1, name: "owner", role: "admin" }],
      },
      heard,
    );
    const mounted = await mount(withServices(<SignIn />, services));
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.textContent).toContain("Set up this server");
    await enter(mounted.container.querySelector('input[name="setupCode"]'), "gh3k-c5vq-hhvh");
    await enter(mounted.container.querySelector('input[name="name"]'), "owner");
    await enter(mounted.container.querySelector('input[type="password"]'), "a password");
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(heard.find((each) => each.methodAndPath === "POST /setup")?.body).toEqual({
      setupCode: "gh3k-c5vq-hhvh",
      name: "owner",
      password: "a password",
    });
    expect(services.session.token()).toBe("admin-token");
    mounted.unmount();
  });

  it("offers the server's guess at its address in the house, and sends the one confirmed (D452 §4)", async () => {
    const heard: Heard[] = [];
    const services = servedBy(
      {
        "GET /setup": [200, { isRequired: true, addressAtHome: "192.168.1.20" }],
        "POST /setup": [201, { id: 1, name: "owner", role: "admin" }],
        "POST /session": [201, { token: "admin-token", deviceSecret: "s", user: {} }],
      },
      heard,
    );
    const mounted = await mount(withServices(<SignIn />, services));
    const address = mounted.container.querySelector<HTMLInputElement>(
      'input[name="addressAtHome"]',
    );
    expect(address?.value).toBe("192.168.1.20");
    await enter(mounted.container.querySelector('input[name="setupCode"]'), "gh3k-c5vq-hhvh");
    await enter(mounted.container.querySelector('input[name="name"]'), "owner");
    await enter(mounted.container.querySelector('input[type="password"]'), "a password");
    await enter(address, "192.168.1.25");
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(heard.find((each) => each.methodAndPath === "POST /setup")?.body).toEqual({
      setupCode: "gh3k-c5vq-hhvh",
      name: "owner",
      password: "a password",
      addressAtHome: "192.168.1.25",
    });
    mounted.unmount();
    const known = await mount(
      withServices(
        <SignIn />,
        servedBy({
          "GET /setup": [
            200,
            { isRequired: true, addressAtHome: "192.168.1.20", isAddressAtHomeKnown: true },
          ],
        }),
      ),
    );
    expect(known.container.querySelector('input[name="addressAtHome"]')).toBeNull();
    known.unmount();
  });

  it("says when the setup code is wrong, and goes back to sign-in", async () => {
    const services = servedBy({
      "GET /setup": setUpAlready,
      "POST /session": refusal(409, "setupRequired"),
      "POST /setup": refusal(403, "forbidden"),
    });
    const mounted = await mount(withServices(<SignIn />, services));
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.textContent).toContain("That setup code is wrong");
    await click(buttonWithText(mounted.container, "Back"));
    expect(mounted.container.textContent).toContain("Get a code");
    mounted.unmount();
  });

  it("marks the setup code invalid while a wrong one shows, and says where it is politely, as no one did anything", async () => {
    const services = servedBy({
      "GET /setup": [200, { isRequired: true }],
      "POST /setup": refusal(403, "forbidden"),
    });
    const mounted = await mount(withServices(<SignIn />, services));
    expect(mounted.container.querySelector('[role="alert"]')).toBeNull();
    expect(mounted.container.querySelector("output")?.textContent).toContain("SETUP-CODE.txt");
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    const code = mounted.container.querySelector('input[name="setupCode"]');
    const line = mounted.container.querySelector('[role="alert"]');
    expect(line?.textContent).toContain("That setup code is wrong");
    expect(code?.getAttribute("aria-invalid")).toBe("true");
    expect(code?.getAttribute("aria-describedby")).toBe(line?.id);
    expect(mounted.container.querySelectorAll("[aria-invalid]")).toHaveLength(1);
    await enter(code, "ABCD");
    expect(code?.hasAttribute("aria-invalid")).toBe(false);
    mounted.unmount();
  });
});

describe("a server that needs setting up", () => {
  it("says where its setup code is: the data folder's file, and the container's log (D449 §3)", async () => {
    const mounted = await mount(
      withServices(<SignIn />, servedBy({ "GET /setup": [200, { isRequired: true }] })),
    );
    for (const place of [
      "SETUP-CODE.txt",
      "appdata/orpheum",
      "Services > Compose > Containers",
      "docker logs orpheum-core",
    ]) {
      expect(mounted.container.textContent).toContain(place);
    }
    mounted.unmount();
  });

  it("on Windows says the code is in the core's log alone, before and after a wrong one (D594)", async () => {
    const mounted = await mount(
      withServices(
        <SignIn />,
        servedBy({
          "GET /setup": [200, { isRequired: true, isSetupCodeInLogAlone: true }],
          "POST /setup": refusal(403, "forbidden"),
        }),
      ),
    );
    const said = (): string => mounted.container.textContent;
    expect(said()).toContain("docker compose logs orpheum-core");
    expect(said()).not.toContain("SETUP-CODE.txt");
    expect(said()).not.toContain("appdata");
    await fillRequired(mounted.container);
    await submit(mounted.container.querySelector("form"));
    expect(mounted.container.querySelector('[role="alert"]')?.textContent).toContain(
      "in the server's log (in the compose file's folder, docker compose logs orpheum-core)",
    );
    expect(said()).not.toContain("SETUP-CODE.txt");
    mounted.unmount();
  });

  it("opens on setting it up, with no sign-in tried first (A31)", async () => {
    const heard: Heard[] = [];
    const mounted = await mount(
      withServices(<SignIn />, servedBy({ "GET /setup": [200, { isRequired: true }] }, heard)),
    );
    expect(mounted.container.textContent).toContain("Set up this server");
    expect(heard.map((each) => each.methodAndPath)).toEqual(["GET /setup"]);
    mounted.unmount();
    const setUp = await mount(
      withServices(<SignIn />, servedBy({ "GET /setup": [200, { isRequired: false }] })),
    );
    expect(setUp.container.textContent).not.toContain("Set up this server");
    expect(setUp.container.textContent).toContain("Get a code");
    setUp.unmount();
  });
});
