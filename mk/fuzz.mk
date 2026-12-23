# SPDX-License-Identifier: AGPL-3.0-or-later
# ABOUTME: The Go fuzz targets, each run for FUZZTIME: CI's nightly fuzz job, and a developer's here.
# ABOUTME: Their seeds already run in every `go test`; this looks for new failures.

FUZZTIME ?= 2m

# Each Fuzz function of every package, one at a time, as `go test -fuzz` takes one target a run. A
# failure leaves its input in the package's testdata/fuzz/<target>/, which is committed as a seed
# with its fix; every target runs whatever an earlier one found, and the run fails if any did.
.PHONY: fuzz
fuzz: ## Run every Go fuzz target for FUZZTIME (default 2m) each: CI's nightly fuzz job
	@failed=""; \
	for file in $$(git ls-files '*_test.go' | xargs grep -l '^func Fuzz'); do \
	  package="./$$(dirname "$$file")/"; \
	  for target in $$(sed -n 's/^func \(Fuzz[A-Za-z0-9_]*\)(.*/\1/p' "$$file"); do \
	    echo "fuzz: $$target in $$package for $(FUZZTIME)"; \
	    go test -run '^$$' -fuzz "^$$target\$$" -fuzztime $(FUZZTIME) "$$package" || failed="$$failed $$target"; \
	  done; \
	done; \
	if [ -n "$$failed" ]; then echo "fuzz: failed:$$failed (each input is in its package's testdata/fuzz/)"; exit 1; fi; \
	echo "fuzz: every target ran $(FUZZTIME) with no failure"
