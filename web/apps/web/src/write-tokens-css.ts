// SPDX-License-Identifier: MPL-2.0

/**
 * Writes tokens.css from tokens.ts: `node web/apps/web/src/write-tokens-css.ts` from the
 * repository, or `npm --prefix web run tokens --workspace @orpheum/web`.
 */

import { writeFileSync } from "node:fs";

import { tokensCss } from "./tokens-css.ts";

writeFileSync(new URL("tokens.css", import.meta.url), tokensCss());
