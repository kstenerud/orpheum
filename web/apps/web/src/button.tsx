// SPDX-License-Identifier: MPL-2.0

import type { ComponentPropsWithRef, JSX } from "react";

import { ButtonByRole } from "./button-by-role.tsx";

/**
 * How a Button is drawn (base.css): `plain`, a control's quiet outline, most buttons' look; `main`,
 * the page's one main action, the accent's fill (ui.md, rule 9; D833); `quiet`, a button of less
 * weight than plain. The irreversible red is no variant: it is drawn only in the confirm
 * (confirm-button.tsx, ui.md rule 8, D538 §4), so a red action is always one that asks.
 */
export type ButtonVariant = "plain" | "main" | "quiet";

/** Each variant's class, written out whole, so a search for a stylesheet's class finds it. */
const variantClass: Readonly<Record<ButtonVariant, string | undefined>> = {
  plain: undefined,
  main: "main",
  quiet: "quiet",
};

/** A Button drawn as a `<button>`, as every one is but one a key moves onto on a long list's page. */
type ButtonAsButton = Omit<ComponentPropsWithRef<"button">, "className" | "type"> & {
  readonly variant: ButtonVariant;
  /** A form's submit, or a button of its own (the default). */
  readonly type?: "button" | "submit";
  readonly isByRole?: false;
};

/**
 * A Button drawn by role (button-by-role.tsx): one a key moves onto on a page of a long list, where
 * Silk on a Fire TV lays the whole page out each time a key focuses a `<button>`.
 */
type ButtonAsRole = Omit<ComponentPropsWithRef<"div">, "className" | "role" | "onKeyDown"> & {
  readonly variant: ButtonVariant;
  readonly isByRole: true;
};

/**
 * A button with a named look (the client audit's §4.2, D895): its variant names the look base.css
 * gives it, so a look misspelt fails the type check rather than drawing a plain button unseen. It is
 * a `<button>`, of type button unless a form's submit; or, where `isByRole`, a button by role
 * (button-by-role.tsx), the TV's rule for one a key moves onto on a long list's page, pressed and
 * drawn as a `<button>` is. It takes everything its element takes but a class: a look one button
 * needs is a variant here.
 */
export function Button(props: ButtonAsButton | ButtonAsRole): JSX.Element {
  if (props.isByRole === true) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars -- taken out: the choice of element is no attribute of it
    const { variant, isByRole, ...rest } = props;
    return <ButtonByRole {...rest} className={variantClass[variant]} />;
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- taken out: the choice of element is no attribute of it
  const { variant, type, isByRole, ...rest } = props;
  return <button type={type ?? "button"} className={variantClass[variant]} {...rest} />;
}
