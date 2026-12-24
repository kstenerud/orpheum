// SPDX-License-Identifier: MPL-2.0

import "./devices-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { registrationUrl } from "./accounts.ts";
import { ActivateDevice } from "./device-activation.tsx";
import { HomeAddress } from "./home-address.tsx";
import { useMyDevices } from "./my-devices.ts";
import { useOwnLink } from "./own-account.ts";
import { Page } from "./page.tsx";
import { QrCode } from "./qr-code.tsx";
import { useServices } from "./services.ts";
import { useMe } from "./signed-in-me.ts";
import { YourDevices } from "./your-devices.tsx";

/**
 * The person's devices and the ways to add one (D838 K72): a television's, by the code it shows
 * (D288), its check code and its warning kept whole; a phone's or a computer's, by the person's own
 * link and the server's home address, each saying what it is for; then the devices themselves. A
 * session a code signed in (D292 §4) is told why it can do no more, and sees the home address and its
 * devices alone (D838 K73, plan 8.2).
 */
export function Devices(): JSX.Element {
  const { t } = useTranslation();
  const [devices, reload] = useMyDevices();
  const { me } = useMe();
  const canManage = me.state === "loaded" && me.value.canManageAccount;
  return (
    <Page heading={t("devices.heading")}>
      {me.state === "loaded" && !canManage ? <p>{t("account.notOnThisDevice")}</p> : null}
      {canManage ? <p>{t("devices.pageExplain")}</p> : null}

      {canManage ? <ActivateHere onActivated={reload} /> : null}
      <AddPhoneOrComputer
        addresses={me.state === "loaded" ? (me.value.homeAddresses ?? []) : []}
        hasOwnLink={canManage}
      />
      <YourDevices devices={devices} onChanged={reload} canManage={canManage} />
    </Page>
  );
}

/**
 * Activate a device on one's account, with the device's QR code the address carries, if any (D321),
 * which leaves the address once answered.
 */
function ActivateHere(props: { readonly onActivated: () => void }): JSX.Element {
  const { navigation } = useServices();
  const route = navigation.route();
  const scanned = route.screen === "devices" ? route.scanned : undefined;
  if (scanned === undefined) {
    return <ActivateDevice onActivated={props.onActivated} />;
  }
  return (
    <ActivateDevice
      onActivated={props.onActivated}
      scanned={scanned}
      onScannedAnswered={() => {
        navigation.replace({ screen: "devices" });
      }}
      onCastStarted={() => {
        // This device now casts to it: the person goes on to choose what plays there (D469 §1).
        navigation.replace({ screen: "home" });
      }}
    />
  );
}

/**
 * The ways a phone or a computer finds the server (D838 K72): the person's own link where they have
 * one, and the server's home address where it has one, each saying what it is for; absent with
 * neither. A session a code signed in has no own link here (plan 8.2).
 */
function AddPhoneOrComputer(props: {
  readonly addresses: readonly string[];
  readonly hasOwnLink: boolean;
}): JSX.Element | null {
  const { t } = useTranslation();
  const ownLink = useOwnLinkText(props.hasOwnLink);
  if (ownLink === undefined && props.addresses.length === 0) {
    return null;
  }
  return (
    <section aria-labelledby="devices-add-heading">
      <h2 id="devices-add-heading">{t("devices.addHeading")}</h2>
      {ownLink === undefined ? null : (
        <div className="devices__own-link">
          <p>{t("devices.ownLinkFor")}</p>
          <QrCode text={ownLink} label={t("account.yourLinkQr")} />
          <output className="share__link">{ownLink}</output>
        </div>
      )}
      {props.addresses.length === 0 ? null : (
        <div className="devices__home-address">
          <p>{t("devices.homeAddressFor")}</p>
          <HomeAddress addresses={props.addresses} />
        </div>
      )}
    </section>
  );
}

/**
 * The link this person registered by, which leads any device of theirs back to the server and signs
 * no one in (D292 §4, D290 §10); undefined while they have none the server kept, or where it is not
 * theirs to show.
 */
function useOwnLinkText(isAsked: boolean): string | undefined {
  const { navigation } = useServices();
  const own = useOwnLink();
  if (!isAsked || own.state !== "loaded" || own.value?.secret === undefined) {
    return undefined;
  }
  return registrationUrl(navigation.origin(), {
    secret: own.value.secret,
    link: own.value.link,
  });
}
