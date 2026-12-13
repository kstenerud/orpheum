// SPDX-License-Identifier: MPL-2.0

import { useCallback, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { ButtonByRole } from "./button-by-role.tsx";
import { IconButton } from "./icon-button.tsx";
import { Cluster } from "./layout.tsx";
import { GearIcon } from "./icons.tsx";
import {
  automaticMagnification,
  chooseMagnification,
  postersARowHere,
  useMagnificationChoice,
} from "./magnification.ts";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";

/** One of the setting's two steps: a button that does nothing at its end of the range. */
function Step(props: { label: string; sign: string; to: number | undefined }): JSX.Element {
  const { to } = props;
  return (
    <ButtonByRole
      aria-label={props.label}
      aria-disabled={to === undefined ? true : undefined}
      onClick={
        to === undefined
          ? undefined
          : () => {
              chooseMagnification(to);
            }
      }
    >
      {props.sign}
    </ButtonByRole>
  );
}

/**
 * This device's poster magnification, set (magnification.ts; the owner, 2026-12-13): − for smaller
 * posters, one more a row, + for larger, one fewer, each still at its end of the device's range, and
 * Default, the way back to the device's own, still while the device draws at its own. No number is
 * shown or typed: the page behind it is the reading. The one control of it, on the This device page
 * and in the gear of every page of posters.
 */
export function MagnificationSetting(): JSX.Element {
  const { t } = useTranslation();
  const chosen = useMagnificationChoice();
  const isAutomatic = chosen === "automatic";
  const count = isAutomatic ? automaticMagnification() : chosen;
  const { fewest, most } = postersARowHere();
  return (
    <Cluster space="3">
      <span>{t("magnification.label")}</span>
      <Step label={t("magnification.smaller")} sign="−" to={count < most ? count + 1 : undefined} />
      <Step
        label={t("magnification.larger")}
        sign="+"
        to={count > fewest ? count - 1 : undefined}
      />
      <ButtonByRole
        aria-disabled={isAutomatic ? true : undefined}
        onClick={
          isAutomatic
            ? undefined
            : () => {
                chooseMagnification("automatic");
              }
        }
      >
        {t("magnification.default")}
      </ButtonByRole>
    </Cluster>
  );
}

/**
 * A page of posters' gear where it has no other (Home, Films, Series; the owner, 2026-12-13): a
 * button opening a dialog of this device's magnification, the posters behind it drawn again as it
 * changes. One library's page has the setting in its own gear's dialog (library-configure.tsx).
 */
export function MagnificationButton(): JSX.Element {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => {
    setIsOpen(false);
  }, []);
  return (
    <>
      <IconButton
        label={t("magnification.open")}
        icon={<GearIcon />}
        isExpanded={isOpen}
        onClick={() => {
          setIsOpen(true);
        }}
      />
      {isOpen ? (
        <ModalDialog
          label={t("magnification.label")}
          footer={<DialogClose onClose={close} />}
          onClose={close}
        >
          <MagnificationSetting />
        </ModalDialog>
      ) : null}
    </>
  );
}
