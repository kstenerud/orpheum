// SPDX-License-Identifier: MPL-2.0

/** The behaviour hooks of welcome.tsx, kept apart from its view so that another view layer can take them (D895). */

import "./libraries-words.ts";
import { stepAfter } from "./library-offer-kinds.ts";
import type { WelcomeStep } from "./router.ts";
import { useServices } from "./services.ts";

/** Goes on to the page after step, in its place, so Back does not return to one already done. */
export function useGoOn(step: WelcomeStep | undefined): () => void {
  const { navigation } = useServices();
  return () => {
    navigation.replace(stepAfter(step));
  };
}
