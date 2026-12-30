// SPDX-License-Identifier: MPL-2.0

import { linkKinds } from "@orpheum/sdk/link";
import { useId, useState, type JSX } from "react";
import { useTranslation } from "react-i18next";

import { Cluster } from "./layout.tsx";
import { CopyButton } from "./copy-button.tsx";
import { useDeviceForm } from "./device-on-root.ts";
import { QrCode } from "./qr-code.tsx";
import { useInviteFocused } from "./together-invite-focus.ts";
import { useServices } from "./services.ts";
import type { Issued } from "./together-inviting.ts";
import { useLinkActionsLayout } from "./together-link-hooks.ts";
import { shareLink } from "./web-share.ts";

/**
 * The link a person joins by: its origin, /t, and the secret after # so no request carries it (D243
 * §3, D776 §1). The server names it, at the discovery's client while one has claimed it, else at
 * this page's origin; one it did not name is made the same way here.
 */
function togetherUrl(origin: string, issued: Pick<Issued, "secret" | "link">): string {
  return issued.link ?? `${origin}/${linkKinds.together}#${issued.secret}`;
}

/**
 * Copy link, and Share… where the device can send it itself, first and the main one on a touch
 * screen, one over the other on a phone (useLinkActionsLayout); onRefused told where either is
 * refused.
 */
function LinkActions(props: { readonly url: string; readonly onRefused: () => void }): JSX.Element {
  const { t } = useTranslation();
  const { canShare, isShareFirst, isStacked } = useLinkActionsLayout();
  const copy = (
    <CopyButton
      text={props.url}
      label={t("watchTogether.copyLink")}
      copiedNote={t("share.copied")}
      refusedNote={t("watchTogether.copyRefused")}
      onRefused={props.onRefused}
      className={
        isShareFirst ? "watch-together__copy" : "watch-together__copy watch-together__main"
      }
    />
  );
  const share = canShare ? (
    <button
      type="button"
      className={
        isShareFirst ? "watch-together__share watch-together__main" : "watch-together__share"
      }
      onClick={() => {
        shareLink(props.url, props.onRefused);
      }}
    >
      {t("watchTogether.share")}
    </button>
  ) : null;
  return (
    <div
      className={
        isStacked
          ? "watch-together__link-actions watch-together__link-actions--stacked"
          : "watch-together__link-actions"
      }
    >
      {isShareFirst ? share : copy}
      {isShareFirst ? copy : share}
    </div>
  );
}

/**
 * A link to pass on, just made or shown again (D740's slice 5): as a QR code a phone's camera opens,
 * Copy link, and Share… where the device can send it itself, the main one on a touch screen (LinkActions);
 * the text itself folded away, unfolded where the browser refuses the copy or the share so it can be
 * selected, and until when it admits whoever it is for (D346). Drawn in place of the invite (InviteInline);
 * under it Invite someone else, which goes back to the invite, and Done.
 */
export function IssuedLink(props: {
  readonly issued: Issued;
  readonly onInviteAnother: () => void;
  readonly onDone: () => void;
}): JSX.Element {
  const { t } = useTranslation();
  const { navigation } = useServices();
  const [isShown, setIsShown] = useState(false);
  // A phone is held out to the person beside it, or sends from where it is (the boards' PhoneFlowLink).
  const form = useDeviceForm();
  const { note } = props.issued;
  const url = togetherUrl(navigation.origin(), props.issued);
  const heading = t("watchTogether.issued", { note });
  const headingId = useId();
  const partRef = useInviteFocused();
  const show = (): void => {
    setIsShown(true);
  };
  return (
    <section className="watch-together__invite" aria-labelledby={headingId} ref={partRef}>
      <h3 id={headingId} tabIndex={-1}>
        {heading}
      </h3>
      <div className="watch-together__link">
        <QrCode text={url} label={t("watchTogether.qrLabel", { note })} />
        <div className="watch-together__link-text">
          <p>
            {t(form === "phone" ? "watchTogether.scanOrSendPhone" : "watchTogether.scanOrSend")}
          </p>
          <LinkActions url={url} onRefused={show} />
          <details
            open={isShown}
            onToggle={(event) => {
              setIsShown(event.currentTarget.open);
            }}
          >
            <summary>{t("watchTogether.showTheLink")}</summary>
            <output className="watch-together__url">{url}</output>
          </details>
          <p className="watch-together__aside">{t("watchTogether.worksUntilEnd", { note })}</p>
        </div>
      </div>
      <Cluster space="2" justify="end">
        <button type="button" onClick={props.onInviteAnother}>
          {t("watchTogether.inviteAnother")}
        </button>
        <button type="button" onClick={props.onDone}>
          {t("dialog.done")}
        </button>
      </Cluster>
    </section>
  );
}
