# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The Makefile's targets that deploy a build to a folder on this machine, included where they
# ABOUTME: stood in it: one concern, out of the Makefile once it passed check_source's 800 lines again (2026-12-21).

.PHONY: deploy
deploy: ## Deploy this checkout's commit to DIR, on this machine (MEDIA= the first time; FORCE=yes skips the question an untagged commit or a modified tree asks)
	@test -n "$(DIR)" || { echo "usage: make deploy DIR=<deployment directory> [MEDIA=<folder>...] [FORCE=yes]" >&2; exit 2; }
	@deploy/release/build.sh --checkout "$(DIR)" $(if $(filter yes,$(FORCE)),--force) $(foreach folder,$(MEDIA),--media "$(folder)")

.PHONY: deploy-published
deploy-published: ## Install the published image TAG to DIR as a household does: its own install script, piped to sh (MEDIA= the first time)
	@test -n "$(TAG)" -a -n "$(DIR)" || { echo "usage: make deploy-published TAG=<version, or latest> DIR=<deployment directory> [MEDIA=<folder>...]" >&2; exit 2; }
	@test -f "$(DIR)/values.toml" -o -n "$(MEDIA)" || { echo "$(DIR) holds no deployment yet: name the folders that hold the films and series, MEDIA=\"/path/to/films /path/to/shows\"" >&2; exit 2; }
	docker run --rm ghcr.io/kstenerud/orpheum:$(TAG) install-script | sh -s -- --dir "$(DIR)" $(foreach folder,$(MEDIA),--media "$(folder)")
