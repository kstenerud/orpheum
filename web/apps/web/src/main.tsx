// SPDX-License-Identifier: MPL-2.0

import { keepInstallOffers } from "./install-offer.ts";
import { loadThisPagesPart } from "./own-part-start.ts";

// The browser's offer to install the client is kept from the first, as it can come before the
// page's part has loaded (install-offer.ts).
keepInstallOffers(window);

// The page loads only its own part, the loader or the core's client, asked again when it does not
// come (part-load.ts), showing Loading… while it waits.
void loadThisPagesPart({
  loader: async () => await import("./loader-main.tsx"),
  client: async () => await import("./client-main.tsx"),
});
