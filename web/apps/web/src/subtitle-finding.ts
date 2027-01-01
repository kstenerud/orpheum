// SPDX-License-Identifier: MPL-2.0

/**
 * Finding a subtitle a file lacks (D224): listing what OpenSubtitles has for it in a language (GET
 * /files/{id}/subtitle-candidates), and fetching one, which spends one of the account's downloads
 * (POST /files/{id}/subtitles), one request at a time.
 */

import type { Api } from "@orpheum/sdk/client";
import type { components } from "@orpheum/sdk/gen/api";

import { idempotent } from "@orpheum/sdk/idempotent";
import { useState } from "react";
import { ApiProblem, dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";

/** What the server lists when asked for subtitles: the candidates and the downloads left. */
export type SubtitleOffer = components["schemas"]["SubtitleCandidatesOutputBody"];

/** A candidate chosen to fetch: its id at OpenSubtitles, and the language it was listed in. */
interface CandidateChosen {
  readonly providerFileId: number;
  readonly language: string;
}

/** The file a request is about, and the headers it is asked by where given. */
interface AskedAbout {
  readonly fileId: number;
  readonly headers: RequestHeaders | undefined;
}

/** Lists the subtitles that can be fetched for a file in a language. */
async function listCandidates(
  api: Api,
  asked: AskedAbout,
  language: string,
): Promise<SubtitleOffer> {
  const { fileId, headers } = asked;
  return dataOrThrow(
    await api.GET("/files/{id}/subtitle-candidates", {
      params: { path: { id: fileId }, query: { language } },
      ...(headers === undefined ? {} : { headers }),
    }),
  );
}

/** Fetches a candidate, which spends one of the account's downloads and becomes the file's choice. */
async function fetchCandidate(
  api: Api,
  chosen: CandidateChosen & AskedAbout,
  idempotencyKey: string,
): Promise<void> {
  const { fileId, headers } = chosen;
  dataOrThrow(
    await api.POST("/files/{id}/subtitles", {
      params: { path: { id: fileId } },
      body: { providerFileId: chosen.providerFileId, language: chosen.language },
      headers: { ...headers, ...idempotent(idempotencyKey).headers },
    }),
  );
}

/** The headers a request is asked by beside the client's own: a Watch Together guest's membership's. */
type RequestHeaders = Readonly<Record<string, string>>;

/** The search's and the fetch's one request, and the ways to ask each. */
export interface SubtitleFinding {
  /** Whether a request runs, why the last failed, and its wait (RequestWait shows it). */
  readonly requestState: RequestState;
  /** Lists the candidates in language, handing them to onListed. */
  readonly search: (language: string, onListed: (offer: SubtitleOffer) => void) => void;
  /**
   * Fetches the candidate chosen, then calls onFetched; or, where today's downloads are spent,
   * onSpent with when they start again, in Unix milliseconds where the server said (D917).
   */
  readonly fetch: (
    chosen: CandidateChosen,
    onFetched: () => void,
    onSpent: (resetAtMs: number | undefined) => void,
  ) => void;
}

/**
 * Finding a subtitle for the file fileId, a failure told in describeFailure's words, asked by
 * headers where given (a Watch Together guest's membership's, D754 §6), else by the sign-in.
 */
export function useSubtitleFinding(
  fileId: number,
  describeFailure: (cause: unknown) => string,
  headers?: RequestHeaders,
): SubtitleFinding {
  const { api } = useServices();
  const requestState = useRequest(describeFailure);
  const { runRequest } = requestState;
  return {
    requestState,
    search: (language, onListed) => {
      runRequest(async () => {
        onListed(await listCandidates(api, { fileId, headers }, language));
      });
    },
    fetch: (chosen, onFetched, onSpent) => {
      runRequest(async (idempotencyKey) => {
        try {
          await fetchCandidate(api, { fileId, headers, ...chosen }, idempotencyKey);
        } catch (cause) {
          const spent = cause instanceof ApiProblem ? cause.withCode("quotaExhausted") : undefined;
          if (spent === undefined) {
            throw cause;
          }
          onSpent(spent.detail?.downloadsResetAtMs);
          return;
        }
        onFetched();
      });
    },
  };
}

/**
 * A search in a language, what it offered, and a download chosen from it (subtitle-search.tsx's);
 * a download past the day's few sets the spent pop-up, with when they start again, and turns each
 * Download off (D917).
 */
export function useSubtitleOffer(
  finding: SubtitleFinding,
  language: string,
  onFetched: () => void,
): {
  readonly offer: SubtitleOffer | undefined;
  readonly clearOffer: () => void;
  readonly search: () => void;
  readonly spent: { readonly resetAtMs: number | undefined } | undefined;
  readonly closeSpent: () => void;
  readonly choose: (candidate: { readonly providerFileId: number }) => void;
} {
  const [offer, setOffer] = useState<SubtitleOffer | undefined>(undefined);
  const [spent, setSpent] = useState<{ readonly resetAtMs: number | undefined } | undefined>(
    undefined,
  );
  const choose = (candidate: { readonly providerFileId: number }): void => {
    const chosen = { providerFileId: candidate.providerFileId, language };
    finding.fetch(chosen, onFetched, (resetAtMs) => {
      setSpent({ resetAtMs });
      // None are left, as the server said: each Download is off until a search asks again.
      setOffer((listed) =>
        listed === undefined
          ? undefined
          : {
              ...listed,
              allowance: { ...listed.allowance, remainingDownloads: 0, isCountKnown: true },
            },
      );
    });
  };
  const closeSpent = (): void => {
    setSpent(undefined);
  };
  const clearOffer = (): void => {
    setOffer(undefined);
  };
  const search = (): void => {
    finding.search(language, setOffer);
  };
  return { offer, clearOffer, search, spent, closeSpent, choose };
}
