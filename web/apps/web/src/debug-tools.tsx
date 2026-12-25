// SPDX-License-Identifier: MPL-2.0

import "./debug-tools.css";

import {
  createContext,
  use,
  useCallback,
  useMemo,
  useRef,
  useState,
  type Context,
  type JSX,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";

import { browserStorage, type StringStorage } from "./browser-storage.ts";
import { useKeepsThePanelAtHome, useShowsThePanelHere } from "./for-testers-panel.ts";
import { ControllersSeen, KeysHeard } from "./keys-heard.tsx";
import { DialogClose, ModalDialog } from "./modal-dialog.tsx";

/** Where this browser keeps whether an admin's debug switch is on (Server › Developer, R72). */
export const isToolsShownKey = "orpheum.debug.isToolsShown";

/** Whether the debug switch is on in this browser: off until turned on, kept by this browser (D755 §4). */
function isDebugSwitchOn(storage: StringStorage = browserStorage()): boolean {
  return storage.getItem(isToolsShownKey) === "1";
}

/** Keeps whether the debug switch is on in this browser. */
function keepDebugSwitch(isOn: boolean, storage: StringStorage = browserStorage()): void {
  if (isOn) {
    storage.setItem(isToolsShownKey, "1");
  } else {
    storage.removeItem(isToolsShownKey);
  }
}

/** Where this browser keeps whether the Debug drawer's Show cast log is ticked. */
export const isCastLogTickedKey = "orpheum.debug.isCastLogTicked";

/**
 * Whether Show cast log is ticked in this browser: off until ticked, kept per browser
 * (the owner, 2026-11-12), and of effect only while debug tools are shown (ChromecastEntry).
 */
export function isCastLogTicked(storage: StringStorage = browserStorage()): boolean {
  return storage.getItem(isCastLogTickedKey) === "1";
}

/** Keeps whether Show cast log is ticked in this browser. */
function keepCastLogTicked(isTicked: boolean, storage: StringStorage = browserStorage()): void {
  if (isTicked) {
    storage.setItem(isCastLogTickedKey, "1");
  } else {
    storage.removeItem(isCastLogTickedKey);
  }
}

/** The debug switch of this browser, as Server › Developer shows and turns it. */
export interface DebugSwitch {
  readonly isOn: boolean;
  readonly turn: (isOn: boolean) => void;
}

/** This device's debug switch, given by the signed-in shell (app.tsx); off where nothing gives it. */
export const DebugSwitchContext: Context<DebugSwitch> = createContext<DebugSwitch>({
  isOn: false,
  turn: () => undefined,
});

/** This device's debug switch, read from browser storage once and kept there at each turn. */
export function useDebugSwitch(): DebugSwitch {
  const [isOn, setIsOn] = useState(() => isDebugSwitchOn());
  const turn = useCallback((isNowOn: boolean) => {
    keepDebugSwitch(isNowOn);
    setIsOn(isNowOn);
  }, []);
  return useMemo(() => ({ isOn, turn }), [isOn, turn]);
}

/**
 * The Debug drawer's panel, given while an admin's debug switch is on on this device (R72, D755 §4),
 * and undefined for anyone else, a viewer above all (R4): every debug tool is drawn into it, never
 * inline, and drawn nowhere where it is undefined.
 */
export const DebugToolsContext: Context<HTMLElement | undefined> = createContext<
  HTMLElement | undefined
>(undefined);

/** Whether debug tools are shown: an admin's switch on, on this device. */
export function useShowsDebugTools(): boolean {
  return use(DebugToolsContext) !== undefined;
}

/**
 * Marks its children a debug tool, the one way a screen marks one: they are drawn into the Debug
 * drawer, where they run from where they are while the drawer is closed, and drawn nowhere while the
 * switch is off or the person is not an admin.
 */
export function InDebugDrawer(props: { readonly children: ReactNode }): ReactNode {
  const panel = use(DebugToolsContext);
  return panel === undefined ? null : createPortal(props.children, panel);
}

/**
 * The class of DebugToolsContext's panel (usePanel): Stack's own classes (layout.tsx), the box being
 * made by the shell, for every tool to portal into.
 */
export const debugPanelClass = "debug-drawer stack layout-space-4";

/**
 * The Debug drawer (R72): an opener at the window's corner, and while open a dialog showing the
 * panel every debug tool is drawn into (InDebugDrawer); while closed the panel is kept in the page,
 * hidden, so the tools in it keep running. Drawn by the shell only while the switch is on for an
 * admin.
 */
export function DebugDrawer(props: { readonly panel: HTMLElement }): JSX.Element {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const homeRef = useRef<HTMLDivElement>(null);
  useKeepsThePanelAtHome(props.panel, homeRef);
  const close = useCallback(() => {
    setIsOpen(false);
  }, []);
  return (
    <>
      {createPortal(<CastLogSetting />, props.panel)}
      {createPortal(<KeysHeard />, props.panel)}
      {createPortal(<ControllersSeen />, props.panel)}
      <div ref={homeRef} hidden />
      <button
        type="button"
        className="debug-drawer__opener"
        aria-haspopup="dialog"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t("debugTools.drawer")}
      </button>
      {isOpen ? (
        <ModalDialog
          label={t("debugTools.drawer")}
          heading={t("debugTools.drawer")}
          onClose={close}
          isWide
          footer={<DialogClose onClose={close} />}
        >
          <DebugPanelShown panel={props.panel} />
        </ModalDialog>
      ) : null}
    </>
  );
}

/**
 * The drawer's Show cast log: whether a Chromecast cast to from here shows its log on the
 * television (the owner, 2026-11-12), once in the Cast menu (R72).
 */
function CastLogSetting(): JSX.Element {
  const { t } = useTranslation();
  const [isTicked, setIsTicked] = useState(() => isCastLogTicked());
  return (
    <label className="debug-drawer__cast-log">
      <input
        type="checkbox"
        checked={isTicked}
        onChange={(event) => {
          keepCastLogTicked(event.target.checked);
          setIsTicked(event.target.checked);
        }}
      />{" "}
      {t("debugTools.castLog")}
    </label>
  );
}

/** Shows the drawer's panel here while drawn, putting it back in its hidden home after. */
function DebugPanelShown(props: { readonly panel: HTMLElement }): JSX.Element {
  const placeRef = useRef<HTMLDivElement>(null);
  useShowsThePanelHere(props.panel, placeRef);
  return <div ref={placeRef} />;
}

/**
 * The debug switch on Server › Developer (R72): whether this device shows debug tools, in the Debug
 * drawer, kept in this browser alone (D755 §4).
 */
export function DebugToolsSetting(): JSX.Element {
  const { t } = useTranslation();
  const { isOn, turn } = use(DebugSwitchContext);
  return (
    <section aria-labelledby="debug-tools-heading">
      <h2 id="debug-tools-heading">{t("debugTools.heading")}</h2>
      <p>{t("debugTools.hint")}</p>
      <label>
        <input
          type="checkbox"
          checked={isOn}
          onChange={(event) => {
            turn(event.target.checked);
          }}
        />{" "}
        {t("debugTools.show")}
      </label>
    </section>
  );
}
