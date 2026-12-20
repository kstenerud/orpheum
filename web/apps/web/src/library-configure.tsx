// SPDX-License-Identifier: MPL-2.0

import "./library-configure.css";

import type { components } from "@orpheum/sdk/gen/api";
import { use, useCallback, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { IconButton } from "./icon-button.tsx";
import { GearIcon } from "./icons.tsx";
import { Link } from "./link.tsx";
import { MagnificationSetting } from "./magnification-setting.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";
import { useLibraryShownChoice } from "./library-shown-choice.ts";
import { problemText } from "./problem.ts";
import { IsAdminContext } from "./is-admin.ts";

/** A library, as the server sends it. */
type LibraryBody = components["schemas"]["LibraryReachedBody"];

/**
 * A library's Configure, on its own list of the Libraries page, for everyone (the owner, 2026-10-27):
 * a button opening a dialog of the person's own choices for it, kept on their account, the one place
 * they are made. Show on Home (D366 §5, *"It's a choice each person makes"*):
 * on, Home's rows draw from it; off, it adds nothing to Home. It has no Show in Films or in Series:
 * those pages are gone (D722). An admin's has Manage this library too,
 * leading to the library's own page, its folders and scans (the owner, 2026-11-08: "'manage this
 * library' should be an option via the gear icon in the library page"); no one else sees it. Escape
 * or a remote's Back closes it. This device's magnification is set here too, as in the gear of every
 * page of posters (magnification-setting.tsx; the owner, 2026-12-13).
 */
export function LibraryConfigure(props: { readonly library: LibraryBody }): JSX.Element {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => {
    setIsOpen(false);
  }, []);
  return (
    <>
      <IconButton
        label={t("libraryConfigure.open")}
        icon={<GearIcon />}
        isExpanded={isOpen}
        onClick={() => {
          setIsOpen(true);
        }}
      />
      {isOpen ? (
        <ModalDialog
          label={t("libraryConfigure.heading", { library: props.library.name })}
          footer={<DialogClose onClose={close} />}
          onClose={close}
        >
          <LibraryChoices library={props.library} />
          <MagnificationSetting />
          <ManageThisLibrary libraryId={props.library.id} />
        </ModalDialog>
      ) : null}
    </>
  );
}

/** An admin's way from the dialog to the library's own page, where it is managed (D361); else nothing. */
function ManageThisLibrary(props: { readonly libraryId: number }): JSX.Element | null {
  const { t } = useTranslation();
  const isAdmin = use(IsAdminContext);
  if (!isAdmin) {
    return null;
  }
  return (
    <p className="library-configure__manage">
      <Link to={{ screen: "library", libraryId: props.libraryId }}>
        {t("libraryConfigure.manage")}
      </Link>
    </p>
  );
}

/**
 * The dialog's choices for library, from the person's choices as who is signed in carries them (GET
 * /me's preferences, D480 §2), read again once one is changed: the dialog reads none of its own.
 */
function LibraryChoices(props: { readonly library: LibraryBody }): JSX.Element | null {
  const { t } = useTranslation();
  const { library } = props;
  const { isShownOnHome, setShownOnHome, refusal } = useLibraryShownChoice(library.id);
  if (isShownOnHome === undefined) {
    return null;
  }
  const problem = refusal === undefined ? undefined : problemText(t, refusal);
  return (
    <>
      <h2>{library.name}</h2>
      <Choice
        label={t("libraryConfigure.showOnHome")}
        text={t("libraryConfigure.showOnHomeText")}
        isOn={isShownOnHome}
        onChange={setShownOnHome}
      />
      <p>{t("libraryConfigure.yoursAlone")}</p>
      {problem === undefined ? null : <output>{problem}</output>}
    </>
  );
}

/** One of the dialog's choices: a checkbox, checked while on, and what it does. */
function Choice(props: {
  readonly label: string;
  readonly text: string;
  readonly isOn: boolean;
  readonly onChange: (isOn: boolean) => void;
}): JSX.Element {
  return (
    <div className="library-configure__choice">
      <label>
        <input
          type="checkbox"
          checked={props.isOn}
          onChange={(event) => {
            props.onChange(event.target.checked);
          }}
        />
        {props.label}
      </label>
      <p className="library-configure__text">{props.text}</p>
    </div>
  );
}
