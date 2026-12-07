> **ABOUTME:** A review of the Synology install documentation against Synology's published pages and
> the release (2026-11-25), with no Synology device at hand.

# Synology documentation review (2026-11-25)

- **Status:** Nothing decided; its fixes were made in "docs(users): the Synology install reads for a newcomer, model check first".

Scope: docs/users/install.md (Before you start, Quick start: Synology, the Synology section,
Updating on a Synology, Hardware encoding) and docs/users/agent-setup.md. No Synology device was
available: every check below is against Synology's published pages, the release, the registry, or
Compose run in the sandbox.

## (a) Claims verified

1. Release asset exists and matches the repo:
   https://github.com/kstenerud/orpheum/releases/latest/download/orpheum-synology.yaml redirects to
   v0.8.12's asset; it is byte-identical to deploy/synology/compose.yaml (the release workflow copies
   it).
2. Image is multi-arch: ghcr.io/kstenerud/orpheum:latest and :v0.8.12 are a manifest list with
   linux/amd64 and linux/arm64 (registry API, https://ghcr.io/v2/kstenerud/orpheum/manifests/latest).
3. `docker compose config` accepts the Synology file with Compose v5.8.0, and with standalone
   Compose v2.9.0 and v2.20.1 (older than any Container Manager is likely to ship). Edited example
   values (/volume2/Media, "1027:100", America/New_York) reach every service through the anchors.
4. Container Manager needs DSM 7.2 (Docker renamed Container Manager in 7.2):
   https://wundertech.net/ and https://mariushosting.com/ guides; Synology package page below.
5. Official model list ("Applied Models"):
   https://www.synology.com/en-global/dsm/packages/ContainerManager. DS118, DS218, DS218play,
   DS418, DS418j, DS119j, RS819 are absent.
6. Community script, models, DSM 7.2+, SSH use, and the "turn off auto update afterwards" step:
   https://github.com/007revad/ContainerManager_for_all_armv8 (last commit 2026-09-10; reports DS218
   working up to DSM 7.4.1 with Container Manager 24.0.2-1706).
7. 32-bit models (DS218j, DS216j and others) cannot run it: same repository's list; CPU table.
8. Processors and memory per model (RTD1296/RTD1293/A3720, DS220j and DS420j on RTD1296, DS119j
   256 MB): https://kb.synology.com/en-global/DSM/tutorial/What_kind_of_CPU_does_my_NAS_have
9. Kernels per platform (3.10, 4.4, 5.10; none at 5.13+, so no Synology has Landlock):
   https://github.com/007revad/Synology_Information_Wiki/blob/main/pages/Linux-Kernel-in-each-platform-arch.md
10. Project wizard: name, Path, Source "Create docker-compose.yml", web portal page, start-after
    option; Build = up --build --no-start; YAML Configurations under Details:
    https://kb.synology.com/en-global/DSM/help/ContainerManager/docker_project?version=7
11. Container Details has a Log tab:
    https://kb.synology.com/en-global/DSM/help/ContainerManager/docker_container?version=7
12. Image update is Action > Update:
    https://kb.synology.com/en-global/DSM/help/ContainerManager/docker_image?version=7
13. SSH is Control Panel > Terminal & SNMP > Terminal, admins only:
    https://kb.synology.com/en-global/DSM/AdminCenter/system_terminal?version=7
14. Shared folder Permissions tab:
    https://kb.synology.com/en-global/DSM/AdminCenter/file_share_privilege?version=7
15. Firewall at Control Panel > Security > Firewall:
    https://kb.synology.com/en-global/DSM/AdminCenter/connection_security_firewall?version=7
16. Info Center General tab (model, DSM version) and Network tab (IP):
    https://kb.synology.com/en-global/DSM/AdminCenter/system_info_center?version=7
17. File Station Properties > General > Location, and Create > Create shared folder:
    https://kb.synology.com/en-global/DSM/help/FileStation/mountremotevolume?version=7,
    https://kb.synology.com/en-global/DSM/help/FileStation/FileBrowser_desc?version=7
18. Installing Container Manager makes the `docker` shared folder (third-party guides, e.g.
    wundertech 2026-08-15).
19. `id` sample `uid=1026 gid=100(users) ... 101(administrators)` (mariushosting "How to Find UID
    and GID", michelfailing.de).
20. Hardware: Intel J/N Celerons have Quick Sync; Ryzen V1500B/R1600, Atom, Xeon D and ARM have no
    usable GPU (CPU table; vendor specs). Reports of DSM dropping the GPU driver on DS225+/DS425+:
    https://nascompares.com/2025/09/24/how-to-get-hardware-transcoding-back-on-your-synology-nas/
21. With the GPU lines uncommented and no .env, Compose warns "RENDER_GID variable is not set" and
    sets `group_add: [""]` (run in the sandbox).

## (b) Claims not verified, and why

1. The exact checkbox label "Start the project once it is created" (KB paraphrases it; kept).
2. The label "Enable SSH service" (KB says tick SSH; kept).
3. "Control Panel → Update & Restore" as the DSM update item (KB page titled "System Update"; kept).
4. Whether Build also starts the project: the KB says no (`--no-start`), Immich's guide says yes.
   The doc now says "if it shows stopped, Action → Start" to cover both.
5. Whether Build pulls a newer `:latest` (hence the doc's Image → Action → Update fallback).
6. The Compose version Container Manager ships (its .spk is encrypted).
7. That the arm64 image runs on RTD1296/A3720 with kernel 4.4 (no emulator, no device).
8. That it runs at all on kernel 3.10 models (Braswell, Avoton) — x86, but 3.10 is very old.
9. Memory needs on 256 MB to 1 GB models.
10. The render group number and `/dev/dri` presence on any given model.
11. `hostname` with `network_mode: host`, and the read-only/no-network node, on Container
    Manager's Docker 20.10/24.0.
12. Whether DSM ACLs are honoured for the container's uid (permissions step).
13. The slow-model claim (direct play fine, re-encode too slow) — from research, not measured.
14. Who a beta tester contacts: install.md names no one; the doc says "the person who invited
    you".
15. The `/unset/N` placeholder folders are made outside /volumeX; DSM updates may remove them.
    Harmless if recreated each start (not checked on DSM).

## (c) Errors found and fixed

1. "Before you start" said the Synology section lists the models that can run Container Manager;
   it listed only the unsupported ones. Now points to the model check and Synology's official list.
2. The script's model list missed the DS418j (RTD1293) and DS119j (A3720).
3. The script's after-step (turn off Container Manager auto-update in Package Center) was missing.
4. Image update said "press Update"; Synology's menu is Action → Update.
5. The Landlock note implied only some models lack it; every Synology's kernel is older than 5.13.
6. Hardware encoding told Synology users to set RENDER_GID, but the Synology file reads no .env:
   the number must be written in place of `${RENDER_GID}`. Added which processors can encode and
   how to check `/dev/dri`.
7. No route for "Build leaves it stopped"; no SSH troubleshooting (Connection refused / Permission
   denied); no way to find the address when DSM is reached through QuickConnect.
8. No help route and no model check before the steps; quick-start links pointed at the section top.

## (d) Questions for the owner

1. Who does a beta tester contact (name, email or chat)? The doc says "the person who invited you".
2. The compose template's GPU comment says `${RENDER_GID}`; on a Synology that stays blank. Change
   the template comment (internal/deployment/templates/household.yaml) to "write the number here"
   for the Synology variant? (Generated file; not touched.)
3. Is a 256 MB DS119j or 512 MB DS120j/DS220j worth supporting, or should the doc say no?
4. Should the doc keep naming the unofficial script at all for a non-technical tester?
5. Is the Update page's own Synology text (web/apps/web/src/locales/en-update.ts, "press Update")
   to be changed to "Action → Update" too? It is code, so left alone.

## (e) Ask the friend first

1. Model name and DSM version (Control Panel → Info Center → General).
2. Does Package Center find Container Manager, and is it installed?
3. Can they sign in as an administrator and turn on SSH (Control Panel → Terminal & SNMP)?
4. Where are the films (File Station → Properties → Location), and how much memory (Info Center)?

## (f) Risks, and what would de-risk each

1. arm64 image on a Realtek RTD1296 with kernel 4.4 and unofficial Container Manager (the DS218
   case): never run. De-risk: before the full install, have the tester run over SSH
   `sudo docker run --rm ghcr.io/kstenerud/orpheum:latest --version`; or boot the image under an
   arm64 4.4 kernel in qemu.
2. Kernel 4.4 / 3.10: no Landlock (documented), and possibly missing seccomp or namespace features
   the node's sandbox expects. De-risk: the same smoke run, plus starting the project and reading
   the System page.
3. Memory (256 MB–2 GB, shared with DSM): the core, node and FFmpeg may be killed. De-risk: measure
   the containers' resident memory at idle and during one direct play on a 1 GB arm64 VM; state a
   minimum in the doc.
4. Hardware encoding: only Intel J/N models can, and DSM may not expose /dev/dri; render group
   must be written by hand. De-risk: ask for the model; have the tester run `ls -n /dev/dri`;
   fix the template comment (question 2).
