// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { TFunction } from "i18next";
import type { components } from "@orpheum/sdk";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { throwIfRefused } from "./problem.ts";
import { ValueChooser } from "./route-chooser.tsx";
import { useServices } from "./services.tsx";
import { StatusNote, useSaveState } from "./status-note.tsx";

type Hardware = components["schemas"]["HardwareBody"];

/** The render nodes among a node's GPUs: the cards VAAPI can be named to encode on (D599 §2). */
export function renderNodesOf(hardware: Hardware): readonly string[] {
  return (hardware.gpus ?? [])
    .map((gpu) => gpu.devicePath)
    .filter((path) => path.startsWith("/dev/dri/renderD"));
}

/**
 * Which card a node's VAAPI encodes on, chosen by an admin: Automatic, the first card that works,
 * or one card the node found, saved as it is chosen (D599 §2). What the node does with it is said
 * under it: the card in use, the card it has yet to choose by, or that the card named did not work,
 * so video is encoded on the processor. Nothing for a node with no card to choose.
 */
export function NodeCardChoice(props: {
  readonly nodeName: string;
  readonly hardware: Hardware;
}): JSX.Element | null {
  const { t } = useTranslation();
  const { api } = useServices();
  const { hardware } = props;
  const [named, setNamed] = useState(hardware.namedCard ?? "");
  const { told, save } = useSaveState();
  const cards = renderNodesOf(hardware);
  if (cards.length === 0 && named === "") {
    return null;
  }
  const choose = (card: string): void => {
    const was = named;
    setNamed(card);
    void save(async () => {
      throwIfRefused(
        await api.PUT("/nodes/{name}/card", {
          params: { path: { name: props.nodeName } },
          body: { card },
        }),
      );
    }).then((isSaved) => {
      if (!isSaved) {
        setNamed(was);
      }
    });
  };
  const choices = [
    { value: "", label: t("system.card.automatic") },
    ...cards.map((card) => ({ value: card, label: card })),
  ];
  if (named !== "" && !cards.includes(named)) {
    choices.push({ value: named, label: t("system.card.notFound", { card: named }) });
  }
  return (
    <>
      <ValueChooser
        fieldLabel={t("system.card.label")}
        isFieldLabelShown
        choices={choices}
        current={named}
        onChoose={choose}
      />
      {told === undefined ? null : <StatusNote told={told} />}
      <p>{cardInUseText(t, hardware, named)}</p>
    </>
  );
}

/** What the node does with the card named: what it encodes on, or that it has yet to choose again. */
function cardInUseText(t: TFunction, hardware: Hardware, named: string): string {
  if (named !== (hardware.cardChosenBy ?? "")) {
    return t("system.card.choosingAgain");
  }
  if (hardware.chosenEncoder === "h264_vaapi" && hardware.chosenCard !== undefined) {
    return t("system.card.inUse", { card: hardware.chosenCard });
  }
  return t("system.card.noneInUse");
}

/**
 * Whether a node encodes on the processor because the card an admin named did not work (D599 §2),
 * the card's path when so.
 */
export function namedCardThatFailed(hardware: Hardware): string | undefined {
  if (hardware.chosenEncoder !== "x264") {
    return undefined;
  }
  return hardware.cardChosenBy;
}
