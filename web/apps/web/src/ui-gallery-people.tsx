// SPDX-License-Identifier: MPL-2.0

import "./ui-gallery.css";
import "./gallery-words.ts";

import type { JSX } from "react";
import { useTranslation } from "react-i18next";

import { Cluster, Stack } from "./layout.tsx";
import { PersonChip, personColourCount, PersonRow } from "./person-chip.tsx";

/** One for each person colour, in join order (D740 §2). */
const joinOrders = Array.from({ length: personColourCount }, (_, index) => index);

/**
 * The UI gallery's people (D740 §2, §7): a chip in each of the eight colours, one ringed as its
 * person talks, the dashed one of someone invited and not here yet, and the rows a list of people
 * draws them in, one of two with the same name said as this tab's person.
 */
export function GalleryPeople(): JSX.Element {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="gallery-people">
      <h2 id="gallery-people">{t("gallery.people.title")}</h2>
      <p>{t("gallery.people.lead")}</p>
      <h3>{t("gallery.people.chips")}</h3>
      <Cluster space="3">
        {joinOrders.map((joinOrder) => (
          <PersonChip
            key={joinOrder}
            letters={String.fromCharCode(65 + joinOrder)}
            joinOrder={joinOrder}
          />
        ))}
      </Cluster>
      <h3>{t("gallery.people.talkingAndInvited")}</h3>
      <Cluster space="3">
        <PersonChip letters="Ka" joinOrder={0} isTalking />
        <PersonChip letters="Gr" joinOrder={2} isInvited />
        <PersonChip letters="?" joinOrder={undefined} />
        <PersonChip letters="S" joinOrder={3} isLinkPoor />
      </Cluster>
      <h3>{t("gallery.people.rows")}</h3>
      <Stack space="2">
        <PersonRow chip={<PersonChip letters="Ka" joinOrder={0} isTalking />}>
          {t("together.person.you", { name: t("gallery.people.sharedName") })}
        </PersonRow>
        <PersonRow
          chip={<PersonChip letters="Ka" joinOrder={1} />}
          detail={t("gallery.people.detail")}
        >
          {t("gallery.people.sharedName")}
        </PersonRow>
        <PersonRow chip={<PersonChip letters="Gr" joinOrder={2} isInvited />}>
          {t("gallery.people.invited")}
        </PersonRow>
        <PersonRow
          chip={<PersonChip letters="S" joinOrder={3} isLinkPoor />}
          detail={t("together.link.poorDetail", { detail: t("gallery.people.here") })}
        >
          {t("gallery.people.poorName")}
        </PersonRow>
      </Stack>
    </section>
  );
}
