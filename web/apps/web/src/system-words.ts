// SPDX-License-Identifier: MPL-2.0

/**
 * The words of This machine, Diagnostics and Network, added as the first of their modules loads, never with the first page (i18n.ts's
 * addWords; the web client's architecture audit of 2026-11-10, Startup 1). Every module that asks
 * for a `system.` word imports this.
 */

import { addWords } from "./i18n.ts";
import { enSystem } from "./locales/en-system.ts";

addWords(enSystem);
