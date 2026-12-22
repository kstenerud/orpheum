// SPDX-License-Identifier: MPL-2.0

import "./ui-gallery.css";
import "./gallery-words.ts";
import "./now-playing-words.ts";

import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { CastHandOverNote } from "./cast-hand-over-note.tsx";
import type { HandOverPhase } from "./player-hand-over-phase.ts";
import { Cluster, Stack } from "./layout.tsx";
import { SessionChip, type SessionChipState } from "./session-chip.tsx";

/**
 * The UI gallery's session parts (R13, R33, R34): every chip state at both sizes, and the
 * hand-over's note waiting, unanswered and refused, each from fixed values, the last press named.
 */
export function GallerySessionParts(): JSX.Element {
  const { t } = useTranslation();
  const [pressed, setPressed] = useState("");
  const press = (what: string) => () => {
    setPressed(what);
  };
  return (
    <section aria-labelledby="gallery-session-parts">
      <h2 id="gallery-session-parts">{t("gallery.sessionParts.title")}</h2>
      <p>{t("gallery.sessionParts.lead")}</p>
      <h3>{t("gallery.sessionParts.computer")}</h3>
      <Chips isCompact={false} press={press} />
      <h3>{t("gallery.sessionParts.phone")}</h3>
      <Chips isCompact press={press} />
      <h3>{t("gallery.sessionParts.note")}</h3>
      <Notes press={press} />
      <output>{pressed === "" ? null : t("gallery.layoutParts.pressed", { what: pressed })}</output>
    </section>
  );
}

/** Every state of both chips. */
function Chips(props: {
  readonly isCompact: boolean;
  readonly press: (what: string) => () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const screen = t("gallery.sessionParts.screen");
  const states: readonly SessionChipState[] = [
    { kind: "output", output: { where: "here" } },
    { kind: "output", output: { where: "handingOver", screen } },
    { kind: "output", output: { where: "another", screen } },
    { kind: "company", company: { who: "alone" } },
    { kind: "company", company: { who: "with", count: 2 } },
    { kind: "company", company: { who: "invited" } },
    { kind: "company", company: { who: "guest", host: t("gallery.sessionParts.host") } },
  ];
  return (
    <Cluster space="2" align="center">
      {states.map((state) => (
        <SessionChip
          key={JSON.stringify(state)}
          state={state}
          isCompact={props.isCompact}
          onPress={props.press(state.kind)}
        />
      ))}
    </Cluster>
  );
}

/** The note in each phase: waiting with 24 s left, picking up at 45:12; unanswered; refused. */
function Notes(props: { readonly press: (what: string) => () => void }): JSX.Element {
  const { t } = useTranslation();
  const screen = t("gallery.sessionParts.screen");
  const phases: readonly HandOverPhase[] = [
    { phase: "waiting", screen, leftMs: 24_000, sentFromPositionMs: 2_712_000 },
    { phase: "noAnswer", screen },
    { phase: "declined", screen },
  ];
  return (
    <Stack space="3">
      {phases.map((state) => (
        <CastHandOverNote
          key={state.phase}
          state={state}
          onCancel={props.press(t("nowPlaying.handOver.cancel"))}
          onTryAgain={props.press(t("nowPlaying.handOver.tryAgain"))}
          onPickAnother={props.press(t("nowPlaying.handOver.pickAnother"))}
        />
      ))}
    </Stack>
  );
}
