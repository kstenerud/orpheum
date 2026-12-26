// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "./confirm-button.tsx";
import { problemText } from "./problem.ts";
import type { HostedElsewhere } from "./session-store.ts";
import { useMoveHere } from "./together-mine.ts";
import { hostHereWords } from "./together-move-words.ts";
import { StatusNote } from "./status-note.tsx";
import { useRequest } from "./use-request.ts";
import { WatchTogetherControls } from "./watch-together.tsx";

/**
 * The host's own Watch Together controls, as with no session (watch-together.tsx). On a device their
 * session is not on (elsewhere), it looks the same, and only its Watch Together press, Invite someone,
 * which starts a session, first says where the session is and offers Host from here (D867 §14):
 * declined, nothing happens and the next press asks again; Host from here moves it here, the one
 * cast the move ends named in the same question (together-move-words.ts).
 */
export function OwnSessionControls(props: {
  readonly elsewhere: HostedElsewhere | undefined;
  readonly onEnded: () => void;
  readonly onInvite: () => void;
}): JSX.Element {
  return props.elsewhere === undefined ? (
    <WatchTogetherControls onEnded={props.onEnded} onInvite={props.onInvite} />
  ) : (
    <AsksBeforeStarting elsewhere={props.elsewhere} onEnded={props.onEnded} />
  );
}

/** The controls as with no session, whose Invite someone asks Host from here first (D867 §14). */
function AsksBeforeStarting(props: {
  readonly elsewhere: HostedElsewhere;
  readonly onEnded: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const [isAsking, setIsAsking] = useState(false);
  const { problem, runRequest } = useRequest((cause) => problemText(t, cause));
  const moveHere = useMoveHere(props.elsewhere);
  return (
    <>
      <WatchTogetherControls
        onEnded={props.onEnded}
        onInvite={() => {
          setIsAsking(true);
        }}
      />
      {isAsking ? (
        <ConfirmDialog
          {...hostHereWords(t, props.elsewhere)}
          confirmLabel={t("watchTogether.hostHere")}
          cancelLabel={t("watchTogether.notNow")}
          isHarmless
          onConfirm={() => {
            runRequest(async (idempotencyKey) => {
              await moveHere(idempotencyKey);
            });
          }}
          onClose={() => {
            setIsAsking(false);
          }}
        />
      ) : null}
      {problem === undefined ? null : <StatusNote told={{ kind: "problem", text: problem }} />}
    </>
  );
}
