// SPDX-License-Identifier: MPL-2.0

import type { JSX } from "react";

import { mount, settleUntil } from "./test-dom.tsx";
import { testServices, withServices } from "./test-services.tsx";

/**
 * The markup of the app at path, signed in as a person: the page knows who is signed in before it
 * draws (D469 §4), so GET /me is answered, as a person's, and nothing else is, as a prerender
 * answers nothing. Taken once the page stops changing, its screen's code loaded. The caller passes
 * the app, which this helper does not import: a shared helper loads no lazily loaded screen
 * (home-imports.test.ts).
 */
export async function signedInMarkupAt(app: JSX.Element, path: string): Promise<string> {
  const send = async (request: Request): Promise<Response> => {
    if (request.method === "GET" && new URL(request.url).pathname.endsWith("/me")) {
      return new Response(
        JSON.stringify({
          id: 1,
          name: "owner",
          role: "user",
          isAdmin: false,
          rights: ["browse", "signOut"],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    return await new Promise<Response>((_resolve, reject) => {
      request.signal.addEventListener("abort", () => {
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  };
  const mounted = await mount(withServices(app, testServices("token", path, send)));
  const { container } = mounted;
  await settleUntil(() => container.querySelector(".app-shell") !== null);
  // No screen's code still loading (screen-load.tsx marks its fallback), and then unchanged for
  // longer than React holds back a Suspense boundary's reveal, about 300 ms. The quiet spell alone
  // was taken while a lazily loaded screen's code was still coming, under make check beside Go's
  // tests: its fallback's markup was returned (2026-11-24).
  let markup = "";
  let changedAt = Date.now();
  await settleUntil(() => {
    if (container.innerHTML !== markup) {
      markup = container.innerHTML;
      changedAt = Date.now();
    }
    return (
      container.querySelector("[data-screen-loading]") === null && Date.now() - changedAt >= 600
    );
  });
  mounted.unmount();
  return markup;
}
