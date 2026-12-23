# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The Makefile's targets that deploy a build to a folder on this machine, and the one that commits the
# ABOUTME: install script households deploy with; out of the Makefile once it passed check_source's 800 lines (2026-12-21).

.PHONY: deploy
deploy: ## Deploy this checkout's commit to DIR, on this machine (MEDIA= the first time; FORCE=yes skips the question an untagged commit or a modified tree asks)
	@test -n "$(DIR)" || { echo "usage: make deploy DIR=<deployment directory> [MEDIA=<folder>...] [FORCE=yes]" >&2; exit 2; }
	@deploy/release/build.sh --checkout "$(DIR)" $(if $(filter yes,$(FORCE)),--force) $(foreach folder,$(MEDIA),--media "$(folder)")

.PHONY: deploy-published
deploy-published: ## Install the published image TAG to DIR as a household does: its own install script, piped to sh (MEDIA= the first time)
	@test -n "$(TAG)" -a -n "$(DIR)" || { echo "usage: make deploy-published TAG=<version, or latest> DIR=<deployment directory> [MEDIA=<folder>...]" >&2; exit 2; }
	@test -f "$(DIR)/values.toml" -o -n "$(MEDIA)" || { echo "$(DIR) holds no deployment yet: name the folders that hold the films and series, MEDIA=\"/path/to/films /path/to/shows\"" >&2; exit 2; }
	docker run --rm ghcr.io/kstenerud/orpheum:$(TAG) install-script | sh -s -- --dir "$(DIR)" $(foreach folder,$(MEDIA),--media "$(folder)")

# The install script each release attaches (D811), rendered from the records folder's ledger with the publisher
# statements after the genesis beside it, held to the chain the binary compiles in, and committed if it changed
# (D812 §3). Run after the ceremony and after every publisher key change, before the next release's tag.
BOOTSTRAP_DIR := deploy/bootstrap

.PHONY: install-script
install-script: ## Commit the install script, and the publisher statements it is held to, from the records folder FOLDER: after the ceremony and every publisher key change
	@test -n "$(FOLDER)" || { echo "usage: make install-script FOLDER=<the records folder, e.g. ~/orpheum-security>" >&2; exit 2; }
	@test -d "$(FOLDER)/ledger/publisher" || { echo "$(FOLDER) holds no publisher chain in ledger/publisher: name the records folder the ceremony made" >&2; exit 2; }
	@mkdir -p $(BOOTSTRAP_DIR)
	go run ./cmd/discovery-sign bootstrap --ledger "$(FOLDER)/ledger" --out $(BOOTSTRAP_DIR)/orpheum-install.sh --statements $(BOOTSTRAP_DIR)/publisher-root
	@$(HERMETIC) go test -count=1 -run 'TestPublishedBootstrap' ./cmd/discovery-sign/ || { echo "install-script: the script is not held to the chain the binary trusts; nothing committed, $(BOOTSTRAP_DIR) left as written" >&2; exit 1; }
	@git add $(BOOTSTRAP_DIR)
	@if git diff --cached --quiet -- $(BOOTSTRAP_DIR); then echo "install-script: $(BOOTSTRAP_DIR) already matches the ledger; nothing to commit"; \
	else git commit -q -m "chore(bootstrap): the install script and publisher statements rendered from the ledger again" -- $(BOOTSTRAP_DIR) && \
		echo "install-script: committed $(BOOTSTRAP_DIR); push it before the next release's tag"; fi
