// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import type { Opened } from "./play-start-timing.ts";
import { useIsStartUnanswered } from "./play-start-wait.ts";
import { problemText } from "./problem.ts";
import { StatusNote } from "./status-note.tsx";
import type { Resource } from "./use-resource.ts";

/**
 * What the Play page shows while its playback opens: Loading…, and, once the start has gone
 * unanswered for playbackUnansweredAfterMs, that the server has not answered, with Try again, the
 * page still waiting meanwhile (the owner's Chrome, 2026-12-31: "Loading…" over a dying connection
 * for good, nothing to do but reload); a start that failed, why, with Try again (onTryAgain); once
 * opened, what render draws of it.
 */
export function OpeningNote(props: {
  readonly opened: Resource<Opened>;
  readonly render: (value: Opened) => JSX.Element;
  readonly onTryAgain: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { opened, onTryAgain } = props;
  const isUnanswered = useIsStartUnanswered(opened.state === "loading");
  if (opened.state === "loaded") {
    return props.render(opened.value);
  }
  if (opened.state === "failed") {
    return (
      <StatusNote told={{ kind: "problem", text: problemText(t, opened.cause), onTryAgain }} />
    );
  }
  return (
    <StatusNote
      told={
        isUnanswered
          ? { kind: "problem", text: t("play.startUnanswered"), onTryAgain }
          : { kind: "loading", text: t("common.loading") }
      }
    />
  );
}
