// SPDX-License-Identifier: MPL-2.0

import "./system-words.ts";

import type { TFunction } from "i18next";
import type { components } from "@orpheum/sdk/gen/api";
import { useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { camelKey } from "./catalogue-key.ts";
import { useNodeCardNaming } from "./node-card.ts";
import { ValueChooser } from "./route-chooser.tsx";
import { StatusNote } from "./status-note.tsx";
import { useSaveState } from "./status-note-hooks.ts";

type Hardware = components["schemas"]["HardwareBody"];

/** The render nodes among a node's GPUs: the cards VAAPI can be named to encode on (D599 §2). */
function renderNodesOf(hardware: Hardware): readonly string[] {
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
  const nameCard = useNodeCardNaming();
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
    void save(() => nameCard(props.nodeName, card)).then((isSaved) => {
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

/** Who makes the cards a kernel driver drives, for the drivers a VAAPI encode is known to run on. */
const cardMakers: Readonly<Record<string, string>> = {
  i915: "Intel",
  xe: "Intel",
  amdgpu: "AMD",
  radeon: "AMD",
};

/**
 * What a node encodes with, said by what it found (the owner, 2026-12-10): VAAPI names the card it
 * opened, its kernel driver and, where the driver tells it, who makes the card, not every card a VA
 * driver might be for. Any other encoder is its own name.
 */
export function chosenEncoderText(t: TFunction, hardware: Hardware): string {
  const card = hardware.chosenCard;
  if (hardware.chosenEncoder !== "h264_vaapi" || card === undefined) {
    return t(`system.encoder.${camelKey(hardware.chosenEncoder)}`);
  }
  const name = card.replace(/^.*\//, "");
  const driver = (hardware.gpus ?? []).find((gpu) => gpu.devicePath === card)?.driver;
  if (driver === undefined) {
    return t("system.encoder.vaapiOnCard", { card: name });
  }
  const maker = cardMakers[driver];
  return maker === undefined
    ? t("system.encoder.vaapiOnDriver", { card: name, driver })
    : t("system.encoder.vaapiOnMaker", { card: name, driver, maker });
}
