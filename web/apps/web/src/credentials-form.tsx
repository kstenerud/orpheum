// SPDX-License-Identifier: MPL-2.0

import "./credentials-form.css";

import type { JSX, ReactNode } from "react";

import { arrivalMark } from "./focus-navigation.ts";
import { submitWith } from "./form-row.tsx";
import { wordmark } from "./logo.ts";
import { productName } from "./product-name.ts";

/**
 * The page every way in is: signing in, registering, a device code. The product's mark above one
 * form, headed, in the middle of the page, so the three look the same and share one set of styles.
 * after, where given, is told the page's heading and comes below the form on the same page, as what
 * happened to copy at a dead end, whose first line says what the page says:
 * put after the page instead, it fell below a page a screen tall, and the owner's ThinkPad, told to
 * copy what happened, showed no way to (2026-11-07). Its fields are Fields (field.tsx) and its button a
 * SubmitButton, so it sets novalidate: what is missing is said at its field, not in the browser's
 * bubble (D538, interface rule 14).
 */
export function CredentialsForm(props: {
  readonly heading: string;
  readonly onSubmit: () => void;
  readonly children: ReactNode;
  readonly after?: ((heading: string) => ReactNode) | undefined;
}): JSX.Element {
  return (
    <main className="credentials-form">
      <img className="credentials-form__logo" {...wordmark} alt={productName} />
      <form
        className="credentials-form__form"
        noValidate
        onSubmit={submitWith(props.onSubmit)}
        {...arrivalMark}
      >
        <h1>{props.heading}</h1>
        {props.children}
      </form>
      {props.after?.(props.heading)}
    </main>
  );
}

/**
 * The same page with nothing to fill in: a link that brought no secret says so, and offers no
 * field or button that could not work. A sign, where given, is drawn above its heading, in a dashed
 * ring: an invite that can no longer be used (the playback batch's board 39).
 */
export function CredentialsNotice(props: {
  readonly heading: string;
  readonly sign?: ReactNode;
  readonly children: ReactNode;
}): JSX.Element {
  return (
    <main className="credentials-form">
      <img className="credentials-form__logo" {...wordmark} alt={productName} />
      <section className="credentials-form__form" {...arrivalMark}>
        {props.sign === undefined ? null : (
          <span className="credentials-form__sign">{props.sign}</span>
        )}
        <h1>{props.heading}</h1>
        {props.children}
      </section>
    </main>
  );
}
