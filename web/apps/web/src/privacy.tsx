// SPDX-License-Identifier: MPL-2.0

import "./privacy.css";

import type { JSX } from "react";
import { Page } from "./page.tsx";
import { Trans, useTranslation } from "react-i18next";

import { issueTrackerOnGitHub, privacySections } from "./privacy-text.ts";

/**
 * Privacy: what the project, a server and the services it reaches receive, which Trakt asks an app
 * to publish before it grants production access (trakt.md, D610). Its heading is the page's h1, as
 * every page's is; signed in it is a screen in the shell, linked from About, and signed out a page
 * of its own (PrivacyPage), at the core's and the loader's address alike.
 */
export function Privacy(): JSX.Element {
  const { t } = useTranslation();
  return (
    <Page heading={t("privacy.heading")}>
      <div className="privacy">
        <p>{t("privacy.intro")}</p>
        {privacySections.map((section) => (
          <section key={section.heading}>
            <h2>{t(`privacy.${section.heading}`)}</h2>
            <ul>
              {section.points.map((point) => (
                <li key={point}>{t(`privacy.${point}`)}</li>
              ))}
            </ul>
          </section>
        ))}
        <h2>{t("privacy.questionsHeading")}</h2>
        <p>
          <Trans
            t={t}
            i18nKey="privacy.questions"
            components={{
              issues: (
                <a href={issueTrackerOnGitHub} rel="noreferrer noopener" target="_blank">
                  {null}
                </a>
              ),
            }}
          />
        </p>
      </div>
    </Page>
  );
}

/** The page signed out, with no shell around it: a reviewer's who has no server (trakt.md). */
export function PrivacyPage(): JSX.Element {
  return (
    <main className="privacy-page">
      <Privacy />
    </main>
  );
}
