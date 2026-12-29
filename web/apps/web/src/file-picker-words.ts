// SPDX-License-Identifier: MPL-2.0

/**
 * The file picker's words, added as the first of its modules loads, never with the first page (i18n.ts's
 * addWords). Every module that asks for a `filePicker.` word imports this.
 */

import { addWords } from "./i18n.ts";
import { enFilePicker } from "./locales/en-file-picker.ts";

addWords(enFilePicker);
