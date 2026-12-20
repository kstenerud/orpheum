// SPDX-License-Identifier: MPL-2.0

import type { JSX, ReactNode } from "react";

import { InputLayer } from "./input-layer.tsx";
import type { Services } from "./services.ts";
import { testServices, withServices } from "./test-services.tsx";

/**
 * Wraps a tree in test services and the input layer the app runs every screen under (input-layer.tsx):
 * keys, controllers, the app's Back and focus kept with each history entry. For a test of input or
 * focus; any other renders under withServices alone, so a change to the input and focus stack reaches
 * only the tests about it (dependency-graph-audit-2026-12-20.md, step 5).
 */
export function withInputLayer(tree: ReactNode, services: Services = testServices()): JSX.Element {
  return withServices(<InputLayer>{tree}</InputLayer>, services);
}
