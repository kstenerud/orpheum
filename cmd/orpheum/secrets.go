// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
)

// rotateUsage is the usage line of `orpheum secrets`, whose job word comes first.
const rotateUsage = "Usage: orpheum secrets rotate --instance <directory>\n"

// commandSecrets runs a job on the key that seals the secrets: `orpheum secrets rotate`.
func commandSecrets(ctx context.Context, call invocation) int {
	if len(call.arguments) == 0 || call.arguments[0] != "rotate" {
		return write(call.stderr, rotateUsage+
			"  rotate: make a new secret.key and re-seal every secret under it, with the server stopped\n",
			exitUsageError)
	}
	call.arguments = call.arguments[1:]
	return commandSecretsRotate(ctx, call)
}

// commandSecretsRotate replaces secret.key with a new key and re-seals every secret under it, with
// the server stopped, as restore runs. It prints counts and the keys' ids, never a value.
func commandSecretsRotate(ctx context.Context, call invocation) int {
	config, configReport, err := call.loadConfigFromFlags("secrets rotate", kindCore, nil)
	if err != nil {
		return call.fail(err)
	}
	call.printConfigNotes(configReport)
	directories, database, err := openExistingDatabase(ctx, config)
	if err != nil {
		return call.fail(err)
	}
	lock, err := directories.LockInstance()
	if err != nil {
		return call.fail(errors.Join(err, database.Close()))
	}
	rotated, err := sealedKeyFile(directories, database).Rotate(ctx, rand.Reader)
	if err = errors.Join(err, database.Close(), lock.Release()); err != nil {
		return call.fail(err)
	}
	text := fmt.Sprintf("secret.key is a new key (id %d; it was %d), and %d sealed values are re-sealed "+
		"under it.\n", rotated.NewKeyID, rotated.OldKeyID, rotated.Resealed)
	if rotated.Unopened > 0 {
		text += fmt.Sprintf("%d were sealed under another key already and are left as they were: "+
			"`orpheum doctor` names the secrets among them to enter again.\n", rotated.Unopened)
	}
	text += "A backup made with --include-key before now holds the old key, which opens only that " +
		"backup's own secrets. Start the server.\n"
	return write(call.stdout, text, exitSuccess)
}
