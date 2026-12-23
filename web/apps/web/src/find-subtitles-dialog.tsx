// SPDX-License-Identifier: MPL-2.0

import "./play-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { ListOption } from "./list-box.tsx";
import { ModalDialog } from "./modal-dialog.tsx";
import { FindSubtitles } from "./subtitle-search.tsx";

/** 💬's Find subtitles, the player's and a cast's remote's alike: opens the search by onFind. */
export function FindSubtitlesOption(props: { readonly onFind: () => void }): JSX.Element {
  const { t } = useTranslation();
  return <ListOption onChoose={props.onFind}>{t("play.findSubtitles.open")}</ListOption>;
}

/**
 * Find subtitles, opened from 💬 in a dialog of its own, closing once one is fetched (D407 §8): the
 * player's, which then reads its tracks again, and a cast's remote's over the receiver's file (the
 * plan's "The cast remote's harder parts", item 3), which then tells the receiver one was fetched,
 * as onFetched says.
 */
export function FindSubtitlesDialog(props: {
  readonly fileId: number;
  /** The headers it asks by: a Watch Together guest's membership's; undefined, the sign-in. */
  readonly headers?: Readonly<Record<string, string>> | undefined;
  readonly onFetched: () => void;
  readonly onClose: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { fileId, onFetched, onClose } = props;
  return (
    <ModalDialog label={t("play.findSubtitles.heading")} onClose={onClose}>
      <FindSubtitles
        fileId={fileId}
        headers={props.headers}
        isOpenAtOnce
        onFetched={() => {
          onClose();
          onFetched();
        }}
      />
    </ModalDialog>
  );
}
