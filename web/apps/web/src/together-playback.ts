// SPDX-License-Identifier: MPL-2.0

import type { Api } from "@orpheum/sdk/client";
import type { MediaCredentials } from "@orpheum/sdk/media-credentials";
import type { TogetherConnection } from "@orpheum/sdk/together-connection";

import type { AroundFile } from "./around-file.ts";
import type { SequenceMoves } from "./player-control.ts";
import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import type { Session } from "./session.ts";
import { useResource, type Resource } from "./use-resource.ts";

/**
 * A Watch Together viewer's page's ways to the core beside its film's playback, which its playback
 * session asks (together-film-session.ts): what plays around the film, and the membership its media
 * loads carry.
 */

/**
 * The session's ⏮ and ⏭ (D471 §2), as a guest's player and the bar draw them: each puts on, for
 * everyone, the episode before or after the session's film, where around has one.
 */
export function sessionMovesOf(
  connection: Pick<TogetherConnection, "command">,
  around: AroundFile | undefined,
): SequenceMoves {
  return {
    previous:
      around?.previous === undefined
        ? undefined
        : () => {
            connection.command({ command: "previous" });
          },
    next:
      around?.upNext === undefined
        ? undefined
        : () => {
            connection.command({ command: "next" });
          },
  };
}

/**
 * What plays after the session's film and before it, in its host's ordering, for a viewer whose link
 * lets them put either on (GET /together/up-next, D471 §3): each undefined where nothing does.
 */
async function requestTogetherAround(
  api: Api,
  headers: Readonly<Record<string, string>>,
): Promise<AroundFile> {
  const answer = dataOrThrow(await api.GET("/together/up-next", { headers }));
  return { upNext: answer.upNext ?? undefined, previous: answer.previous ?? undefined };
}

/**
 * What plays around the session's film fileId for a guest who may put it on (requestTogetherAround),
 * read once for the film, the membership's headers carried (together-guest-controls.tsx, the bar);
 * nothing asked, and nothing around, while isAsked is false: a guest whose link puts on neither.
 */
export function useTogetherAroundRead(
  fileId: number,
  headers: Readonly<Record<string, string>>,
  isAsked = true,
): Resource<AroundFile> {
  const { api } = useServices();
  const [read] = useResource(
    `together-up-next/${String(fileId)}${isAsked ? "" : "/not-yet"}`,
    async (): Promise<AroundFile> =>
      isAsked
        ? await requestTogetherAround(api, headers)
        : { upNext: undefined, previous: undefined },
  );
  return read;
}

/** The membership whose playback this page asked for last, which its media loads are signed with. */

const mediaViewer: { credential: string | undefined } = { credential: undefined };

/**
 * Signs this page's media loads with the membership whose playback it asks for (viewerForMedia): a
 * viewer comes by a link, the viewer cookie on the core's origin alone (D246 §3).
 */
export function playsAsViewer(credential: string): void {
  mediaViewer.credential = credential;
}

/**
 * The viewer's membership this page's media loads carry beside its own sign-in: on another origin
 * than the core's no viewer cookie reaches the core, and a guest signed in to an account of their own
 * found the film gone (staging, 2026-10-14). Undefined until the page plays as a viewer.
 */
function viewerForMedia(): string | undefined {
  return mediaViewer.credential;
}

/** What the page's media loads are signed with, read at each load: its session, and its viewer's. */
export function mediaCredentialsOf(session: Pick<Session, "token">): () => MediaCredentials {
  return () => ({ token: session.token(), viewer: viewerForMedia() });
}
