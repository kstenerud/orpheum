# Addresses

Addresses stay wherever a page keeps its job, even when its name changes. Only four are new:
`/overview`, `/diagnostics`, `/devices` and `/settings/advanced`.

| Today | After | Note |
| --- | --- | --- |
| `/admin` | `/admin` | A phone's list; with room, opens Overview |
| `/needs-attention` | moves to `/overview` | |
| `/identify`, `/failed-files` | stay | Pages beneath Libraries, their trail leading up to it |
| `/libraries…` | stay | |
| `/users`, `/users/<id>` | stay | Named People; `/people/<id>` is a cast member's page |
| `/network` | stays | `/remote-access` still leads here |
| `/update` | stays | Updates and backups |
| `/settings` | stays | The short page |
| `/settings/keys?setting=` | leads to that key's row on `/settings` | `attention-lines.ts` links here |
| `/settings/<section>?setting=` | leads to `/settings/advanced?setting=` | The query must go along (K55) |
| `/jobs`, `/jobs?state=failed` | stay | Activity, beneath Diagnostics |
| `/system` | stays | This machine, beneath Diagnostics. Old docs and compose files send people here, so it says where the address, ports and backups went |
| `/developer` | moves to `/diagnostics` | |
| `/account` | stays | |
| `/account?code=…&key=…` | leads to `/devices` with its query | **A television's QR code.** `movedPath` matches a path alone, so this needs its own rule and test |
| `/switch-user` | moves to `/account` | |
| `/this-device…`, `/your-libraries`, `/about`, `/manage` | stay | |

## What else must follow

- `discovery/strangerreport/routes.go` and `testdata/client-routes.json`: every new route. A route the
  client gains and the list lacks is **held by no test** (the file says so itself): a report from that
  page is refused in silence. Connect serves the same list, so it takes effect there at its next deploy.
- `navigation-places.ts` (`adminScreens`, `listedScreens`, `ownScreens`, `accountRows`), `app-shell.tsx`
  (`destinations`), `attention-pages.ts`, `attention-lines.ts`, `loader-activate.tsx`, `welcome.tsx`,
  `security-update-note.tsx`, `user.tsx`.
- **User docs name these pages.** `docs/users/install.md` (System: about lines 266, 373, 467, 610, 677,
  777, 781, 887, 1000, 1116; Update: 228, 314, 380, 436, 691, 877, 896; Your account: 1179; and "under
  **Manage**", already out of date: 1086, 1089, 1093, 1106, 1143, 1181), `setup-problems.md` (76, 133,
  156, 163, 165, 178, 214, 330, 376), `safety.md` (114), `install-notes.md` (66),
  `sonarr-radarr-bazarr.md` (24). Each slice changes the lines about what it moved, in the same commit.
- **Compose files** say "is on its System page" in a comment (`deploy/{mac,synology,omv,docker,windows,portainer}/compose.yaml`,
  `deploy/catalogue/casaos/docker-compose.yml`). The audit found that comment lines need no new compose
  version; run `scripts/check_released_compose.py` to be sure. Files already on people's machines keep
  the old words, which is why `/system` must keep answering.
