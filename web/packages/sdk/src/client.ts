// SPDX-License-Identifier: MPL-2.0

import createClient, {
  type Client,
  type ClientPathsWithMethod,
  type FetchResponse,
  type MaybeOptionalInit,
  type Middleware,
} from "openapi-fetch";

import { persisting, revalidating } from "./client-answers.ts";
import type { paths } from "./gen/api.ts";
import { foreignAnswerProblem, serversProblemIn } from "./problem.ts";

/** Where the API lives on the server that served the page (plans/cut-a.md §5). */
export const apiPrefix = "/api/v1";

/** The HTTP methods the client calls the API by. */
type ApiMethod = "get" | "put" | "post" | "delete";

/** The options one call of a path takes: its parameters and body, as the API document names them. */
type CallOptions<
  Path extends ClientPathsWithMethod<Client<paths>, Method>,
  Method extends ApiMethod,
> = MaybeOptionalInit<paths[Path], Method>;

/**
 * One method of the client, whose options are checked as they are written. openapi-fetch infers
 * them as a type parameter, and an inferred argument escapes TypeScript's check for a key the
 * type does not have, so a body could name a field the API renamed and still compile (agent
 * failures, A12). Here they are the path's own type, which the check applies to.
 */
type CheckedMethod<Method extends ApiMethod> = <
  Path extends ClientPathsWithMethod<Client<paths>, Method>,
>(
  url: Path,
  ...init: undefined extends CallOptions<Path, Method>
    ? [CallOptions<Path, Method>?]
    : [CallOptions<Path, Method>]
) => Promise<
  FetchResponse<NonNullable<paths[Path][Method]>, CallOptions<Path, Method>, "application/json">
>;

/** The typed client for every endpoint of the API, generated from api/openapi.json. */
export type Api = Omit<Client<paths>, Uppercase<ApiMethod>> & {
  readonly [Method in ApiMethod as Uppercase<Method>]: CheckedMethod<Method>;
};

/** What the client needs: where the server is, and the session token, when there is one. */
export interface ApiOptions {
  /** The server's origin; the page's own when omitted. */
  readonly origin?: string;
  /**
   * Reads the session token, sent in the Authorization header and never in a URL (D154), unless the
   * call names its own: a Watch Together member's membership credential (D246 §3).
   */
  readonly getToken: () => string | undefined;
  /** What sends a request: the browser's fetch when omitted, or a test's stand-in server. */
  readonly fetch?: (request: Request) => Promise<Response>;
}

/**
 * Creates the API client. The token is read on every request, so signing in or out needs no new
 * client. A GET is revalidated by the ETag of the answer it had, and given getTimeoutMs to answer; a
 * GET, and a POST with an Idempotency-Key, is sent once more when it fails to arrive (D891 §3).
 */
export function createApi(options: ApiOptions): Api {
  const api = createClient<paths>({
    baseUrl: (options.origin ?? "") + apiPrefix,
    credentials: "same-origin",
    // A list in a query is one parameter, its values comma-separated (kind=film,series), as the
    // document declares every query parameter (explode false; D432 §1).
    querySerializer: { array: { style: "form", explode: false } },
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });
  const authorise: Middleware = {
    onRequest({ request }) {
      const token = options.getToken();
      if (token !== undefined && !request.headers.has("Authorization")) {
        request.headers.set("Authorization", `Bearer ${token}`);
      }
      return request;
    },
  };
  // Requests pass through these in order, and answers back through them in reverse: an answer is
  // sent again, then revalidated by its ETag, before it is read in the server's shape (D891 §3).
  api.use(authorise, inTheServersShape, revalidating(), persisting());
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the same client: Api narrows only how a call's options are checked
  return api as Api;
}

/**
 * Puts an error answer that is not the server's own, from a proxy in front of it, in the server's
 * shape with foreignAnswerProblem's code, so every caller reads it as a refusal it has words for
 * rather than a failure with none.
 */
const inTheServersShape: Middleware = {
  async onResponse({ response }) {
    if (response.ok || (await serversProblemIn(response.clone())) !== undefined) {
      return response;
    }
    return new Response(JSON.stringify({ error: foreignAnswerProblem(response.status) }), {
      status: response.status,
      statusText: response.statusText,
      headers: { "Content-Type": "application/json" },
    });
  },
};

/** The sizes an image is served at (D212): a closed set, as the server names them. */
export type ArtSize =
  | "portrait-s"
  | "portrait-m"
  | "portrait-l"
  | "landscape-s"
  | "landscape-m"
  | "landscape-l"
  | "landscape-xl"
  | "logo-s"
  | "logo-m";

/** Where every image's address begins (artUrl), which the WebRTC transport ranks below a read (D479). */
export const artPathPrefix: "/api/v1/bytes/art/" = `${apiPrefix}/bytes/art/`;

/**
 * Where every sheet of a film's scrub-bar pictures begins (GET /files/{id}/trickplay's addresses,
 * trickplay.md), which the WebRTC transport ranks below a read as an image (D479): a sheet never
 * holds back the film's bytes.
 */
export const trickplayPathPrefix: "/api/v1/bytes/trickplay/" = `${apiPrefix}/bytes/trickplay/`;

/**
 * The address of one size of an image, by the source SHA-256 a title's artwork names. An <img> sends the
 * media cookie sign-in set, never a token in the address (D154).
 */
export function artUrl(
  sourceSha256: string,
  size: ArtSize,
  format: "webp" | "jpeg" = "webp",
): string {
  return `${artPathPrefix}${encodeURIComponent(sourceSha256)}/${size}.${format}`;
}
