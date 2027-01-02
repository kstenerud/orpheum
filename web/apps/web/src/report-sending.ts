// SPDX-License-Identifier: MPL-2.0

/**
 * Sending a filing or problem report to the project's Connect, exactly as shown (D920), as
 * report-send.tsx shows it: the report as it would be sent, read when the dialog opens (GET
 * /filing-reports/{name}/sent, GET /problem-reports/{id}/sent), and sent by the digest it was shown
 * with (POST …/send), which the server refuses as stale when the text it would send now differs.
 */

import type { components } from "@orpheum/sdk/gen/api";
import { idempotent } from "@orpheum/sdk/idempotent";
import { useState } from "react";

import { dataOrThrow } from "./problem.ts";
import { useServices } from "./services.ts";
import { useRequest, type RequestState } from "./use-request.ts";

/** A report as it would be sent: its Markdown, the digest a send names, and where it goes. */
export type SentReport = components["schemas"]["SentReportBody"];

/** Which report to send: a filing report by its name, or a problem report by its id. */
export type ReportToSend =
  | { readonly kind: "filing"; readonly name: string }
  | { readonly kind: "problem"; readonly id: number };

/** A report's sending: the text to be sent, reading it, sending it, and the id it was sent as. */
export interface ReportSending {
  /** The report as it would be sent, once read; undefined before. */
  readonly sent: SentReport | undefined;
  /** The id the project gave the report once sent; undefined before. */
  readonly sentAs: string | undefined;
  readonly reading: RequestState;
  readonly sending: RequestState;
  /** Reads the report as it would be sent. */
  readonly read: () => void;
  /** Sends the text read, by its digest. */
  readonly send: () => void;
}

/** Sending report, its refusals said in describe's words. */
export function useReportSending(
  report: ReportToSend,
  describe: (cause: unknown) => string,
): ReportSending {
  const { api } = useServices();
  const [sent, setSent] = useState<SentReport | undefined>(undefined);
  const [sentAs, setSentAs] = useState<string | undefined>(undefined);
  const reading = useRequest(describe);
  const sending = useRequest(describe);
  const read = (): void => {
    reading.runRequest(async () => {
      setSent(
        dataOrThrow(
          report.kind === "filing"
            ? await api.GET("/filing-reports/{name}/sent", {
                params: { path: { name: report.name } },
              })
            : await api.GET("/problem-reports/{id}/sent", { params: { path: { id: report.id } } }),
        ),
      );
    });
  };
  const send = (): void => {
    if (sent === undefined) {
      return;
    }
    const body = { digest: sent.digest };
    sending.runRequest(async (idempotencyKey) => {
      const answer = dataOrThrow(
        report.kind === "filing"
          ? await api.POST("/filing-reports/{name}/send", {
              params: { path: { name: report.name } },
              body,
              ...idempotent(idempotencyKey),
            })
          : await api.POST("/problem-reports/{id}/send", {
              params: { path: { id: report.id } },
              body,
              ...idempotent(idempotencyKey),
            }),
      );
      setSentAs(answer.id);
    });
  };
  return { sent, sentAs, reading, sending, read, send };
}
