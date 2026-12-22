# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The Makefile's targets for setting up a machine and a clone, included where they stood in
# ABOUTME: it: one concern, out of the Makefile once it passed check_source's 800 lines (2026-12-22).

# ---------------------------------------------------------------------------------------------
# Setting up a machine
# ---------------------------------------------------------------------------------------------

.PHONY: tools
tools: ## Fetch the pinned golangci-lint and sqlc into .tools/ (make check does it too)
	@$(PYTHON) scripts/fetch_tools.py

.PHONY: setup go-test-lock
setup: hooks go-test-lock web-deps browsers ## Set up a clone: git hooks, go test's lock, web dependencies, the browsers (check, spot, dev and check-pr do their parts)

go-test-lock: ## Make `go test` typed anywhere take the repository's test lock (Go reads no repository setting: points your GOFLAGS' -exec at the main tree's)
	@$(PYTHON) scripts/go_test_lock.py

# The git hooks, which a clone or a rebuilt sandbox lacks until set: without them a commit ran no gate,
# and the pre-bash hook refused every commit until `make setup` was found (2026-10-23). The gates and
# the dev loop set them first, so nothing has to be remembered.
.PHONY: hooks
hooks: ## Point git at .githooks/ if it is not already
	@[ "$$(git config core.hooksPath)" = .githooks ] || \
	  { git config core.hooksPath .githooks && echo "hooks: git hooks now run from .githooks/"; }

.PHONY: clean
clean: ## Remove build output
	@rm -rf bin web/apps/*/dist
	@$(WEBCLIENT_CLEAR)
