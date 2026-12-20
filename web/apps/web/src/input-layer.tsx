// SPDX-License-Identifier: MPL-2.0

/**
 * The input layer in the app (input-commands.ts): started once around every screen, signed in or
 * not, with Back going back in the app's history as the page's own Back does, and focus found again
 * on a page Back returns to.
 */

import { use, type JSX, type ReactNode } from "react";

import "./input-layer.css";

import { useRunsInput } from "./input-layer-run.ts";
import { InputContext } from "./input-told.ts";
import { useServices } from "./services.ts";

/**
 * Runs the input layer around children: keys, controllers, the app's Back and focus kept with each
 * history entry.
 */
export function InputLayer(props: { readonly children: ReactNode }): JSX.Element {
  // One layer a page: a test's withInputLayer gives one, around an app that starts its own.
  const outer = use(InputContext);
  return outer === undefined ? (
    <RunningInputLayer>{props.children}</RunningInputLayer>
  ) : (
    <>{props.children}</>
  );
}

/** The input layer's one run, with what screens tell it. */
function RunningInputLayer(props: { readonly children: ReactNode }): JSX.Element {
  const { navigation } = useServices();
  const told = useRunsInput(navigation);
  return <InputContext value={told}>{props.children}</InputContext>;
}
