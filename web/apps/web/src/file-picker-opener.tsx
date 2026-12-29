// SPDX-License-Identifier: MPL-2.0

import { useState, type JSX } from "react";

import type { FilePickerProps } from "./file-picker.tsx";
import { FilePicker, preloadFilePicker } from "./file-picker-code.tsx";
import type { PickerPlace } from "./file-picker-path.ts";
import { LaterScreen } from "./screen-load.tsx";

/** What a page gives the opener: the picker's own props, but its closing, which the opener keeps. */
export type FilePickerOpenerProps = Omit<FilePickerProps, "onClose" | "onUse" | "onOpened"> & {
  /** What the button says: "Add a folder". */
  readonly opener: string;
  /** The person chose place: the page asks what it asks, then closes the picker by close, or doesn't. */
  readonly onUse: (place: PickerPlace, close: () => void) => void;
  /** The picker closed, by close or by the person. */
  readonly onClosed?: (() => void) | undefined;
};

/**
 * A button that opens the file picker (file-picker.md §3), and the picker while it is open: what Add a
 * folder and This folder moved… each offer. Opened again, it starts where it was last (§2), else at
 * startAt. The picker's code loads as the button is first pointed at or focused, and else as it is
 * pressed, Loading… in its place meanwhile (file-picker-code.tsx).
 */
export function FilePickerOpener(props: FilePickerOpenerProps): JSX.Element {
  const { opener, onUse, onClosed, startAt, ...picker } = props;
  const [isOpen, setIsOpen] = useState(false);
  const [last, setLast] = useState<PickerPlace | undefined>(undefined);
  const close = (): void => {
    setIsOpen(false);
    onClosed?.();
  };
  const preload = (): void => {
    void preloadFilePicker();
  };
  return (
    <>
      <button
        type="button"
        onPointerEnter={preload}
        onFocus={preload}
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {opener}
      </button>
      {isOpen ? (
        <LaterScreen resetKey="file-picker">
          <FilePicker
            {...picker}
            startAt={last ?? startAt}
            onOpened={setLast}
            onUse={(place) => {
              onUse(place, close);
            }}
            onClose={close}
          />
        </LaterScreen>
      ) : null}
    </>
  );
}
