// SPDX-License-Identifier: MPL-2.0

import logoSource from "@orpheum/sdk-web/orpheum-logo.svg";

/**
 * Orpheum's wordmark, the laurel for its O: the banner's way home (app-shell.tsx) and the sign-in
 * pages' heading (credentials-form.tsx). Its size is its viewBox's, given to the image as its width
 * and height, so its box is drawn its shape before the file arrives: over Vite's inline limit, it is
 * fetched apart, and drawn 0 pixels until it came, the sign-in form dropping and the banner's places
 * moving as it did (the late-redraws audit, 2026-11-28).
 */
export const wordmark: { readonly src: string; readonly width: number; readonly height: number } = {
  src: logoSource,
  width: 5491.8,
  height: 897.4,
};
