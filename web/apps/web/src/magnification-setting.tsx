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
  leastMagnification,
  magnificationStep,
  mostMagnification,
  useMagnificationChoice,
} from "./magnification.ts";
import { ModalDialog } from "./modal-dialog.tsx";
import { Stepper } from "./stepper.tsx";

/**
 * This device's magnification, set (magnification.ts; the owner, 2026-12-13): "Poster magnification",
 * a percentage typed or stepped by 5, from the least to the most a person may set, the page behind it
 * drawn again at each change, and beside it Default, the way back to the device's own, which does
 * nothing while the device draws at its own. The one control of it, on the This device page and in
 * the gear of every page of posters.
 */
export function MagnificationSetting(): JSX.Element {
  const { t } = useTranslation();
  const chosen = useMagnificationChoice();
  const isAutomatic = chosen === "automatic";
  const percent = isAutomatic ? automaticMagnification() : chosen;
  return (
    <Cluster space="3">
      <Stepper
        label={t("magnification.label")}
        fieldLabel={t("magnification.field")}
        valueText={
          isAutomatic
            ? t("magnification.automatic", { percent })
            : t("magnification.set", { percent })
        }
        isCaptionOnlySaid
        value={percent}
        min={leastMagnification}
        max={mostMagnification}
        step={magnificationStep}
        unit={t("magnification.unit")}
        stepDownLabel={t("magnification.smaller", { step: magnificationStep })}
        stepUpLabel={t("magnification.larger", { step: magnificationStep })}
        onChange={chooseMagnification}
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
        <ModalDialog label={t("magnification.label")} onClose={close}>
          <MagnificationSetting />
        </ModalDialog>
      ) : null}
    </>
  );
}
