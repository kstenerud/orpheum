// SPDX-License-Identifier: MPL-2.0

import "./tokens.css";
import "./base.css";
// Named here though the shell's own import loads it too: the root says its device before anything draws.
import "./layout-decision.ts";
import "./i18n.ts";

import { StrictMode } from "react";

import { App } from "./app.tsx";
import { ClientBoundary, StartRefusedPage } from "./client-failed.tsx";
import { startTheClient } from "./client-start.ts";
import { ServicesContext } from "./services.ts";

// The client's page: what it draws, handed to its start (client-start.ts), which reaches the page
// and the server.
startTheClient({
  app: (services, signOut) => (
    <StrictMode>
      <ClientBoundary session={services.session} signOut={signOut}>
        <ServicesContext value={services}>
          <App />
        </ServicesContext>
      </ClientBoundary>
    </StrictMode>
  ),
  startRefused: (refusal, text) => (
    <StrictMode>
      <StartRefusedPage refusal={refusal} text={text} />
    </StrictMode>
  ),
});
