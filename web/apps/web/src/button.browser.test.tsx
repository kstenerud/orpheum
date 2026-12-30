// SPDX-License-Identifier: MPL-2.0

/**
 * A Button as a real browser draws it (button.tsx, base.css): each variant's look, the same as a
 * `<button>` or drawn by role, of type button unless a form's submit, and pressed by a click, and by
 * Space where drawn by role.
 */

import "./tokens.css";
import "./base.css";

import { afterEach, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import { Button, type ButtonVariant } from "./button.tsx";
import { ButtonByRole } from "./button-by-role.tsx";
import { mount, type Mounted } from "./test-dom.tsx";

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

/** The one button drawn, as a `<button>` or by role. */
function drawnButton(): HTMLElement {
  const drawn = document.querySelector<HTMLElement>('button, [role="button"]');
  if (drawn === null) {
    throw new Error("no button is drawn");
  }
  return drawn;
}

/** A token's colour, as the browser computes it from tokens.css. */
function tokenColour(token: string): string {
  const probe = document.createElement("div");
  probe.style.color = `var(${token})`;
  document.body.append(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

/** Each variant's fill and border, by the token base.css draws it with. */
const variantLooks: Readonly<
  Record<Exclude<ButtonVariant, "plain" | "quiet">, { fill: string; border: string }>
> = {
  main: { fill: "--color-accent", border: "--color-accent" },
};

describe("a Button (the client audit's §4.2, D895)", () => {
  for (const [variant, look] of Object.entries(variantLooks)) {
    for (const isByRole of [false, true]) {
      it(`draws ${variant} by its fill and border, ${isByRole ? "by role" : "as a <button>"}`, async () => {
        mounted = await mount(
          isByRole ? (
            <Button variant={variant as ButtonVariant} isByRole>
              Go
            </Button>
          ) : (
            <Button variant={variant as ButtonVariant}>Go</Button>
          ),
        );
        const style = getComputedStyle(drawnButton());
        const fill = look.fill === "transparent" ? "rgba(0, 0, 0, 0)" : tokenColour(look.fill);
        expect(style.backgroundColor).toBe(fill);
        expect(style.borderTopColor).toBe(tokenColour(look.border));
      });
    }
  }

  it("draws plain as a bare <button> is, and by role as a bare button by role is", async () => {
    mounted = await mount(
      <div data-buttons>
        <button type="button">Bare</button>
        <Button variant="plain">Plain</Button>
        <ButtonByRole>Bare by role</ButtonByRole>
        <Button variant="plain" isByRole>
          By role
        </Button>
      </div>,
    );
    const [bare, plain, bareByRole, byRole] = [
      ...document.querySelectorAll<HTMLElement>("[data-buttons] > *"),
    ].map((element) => getComputedStyle(element));
    for (const [style, likeIt] of [
      [plain, bare],
      [byRole, bareByRole],
    ]) {
      expect(style?.backgroundColor).toBe(likeIt?.backgroundColor);
      expect(style?.borderTopColor).toBe(likeIt?.borderTopColor);
      expect(style?.minHeight).toBe(likeIt?.minHeight);
    }
  });

  it("is of type button unless a form's submit", async () => {
    mounted = await mount(
      <form>
        <Button variant="main">Plain</Button>
        <Button variant="main" type="submit">
          Send
        </Button>
      </form>,
    );
    expect([...document.querySelectorAll("button")].map((button) => button.type)).toEqual([
      "button",
      "submit",
    ]);
  });

  it("is a button by role in Tab's order where asked, pressed by a click and by Space", async () => {
    const pressed = vi.fn();
    mounted = await mount(
      <Button variant="main" isByRole onClick={pressed}>
        Go
      </Button>,
    );
    const button = drawnButton();
    expect(button.tagName).toBe("DIV");
    expect(button.tabIndex).toBe(0);
    await userEvent.click(button);
    button.focus();
    await userEvent.keyboard(" ");
    expect(pressed).toHaveBeenCalledTimes(2);
  });
});
