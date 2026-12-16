# Clerk to Clerk

Moving users between Clerk instances. Development → production is the common case; any instance to any other works the same way.

## The commands

```sh
clerk migrate export clerk --instance dev                        # prints a run ID; no passwords, TOTP or backup codes
clerk migrate import <export-run-id> --instance prod --dry-run
clerk migrate import <export-run-id> --instance prod --yes       # after the user says yes

clerk migrate import users.csv --source clerk --instance prod --dry-run   # a Dashboard CSV: keeps passwords, TOTP and backup codes
```

`--instance` picks the instance per command, so there is **no key swapping**. Do not comment keys in and out of a `.env` file, do not ask the user to paste two secret keys, and do not call `/v1/instance` yourself. `--instance dev|prod|<instance_id>` is the whole mechanism, as long as the key comes from the linked project or `--app`. An exported `CLERK_SECRET_KEY` outranks the linked project and names its own instance, so a `--instance` that disagrees with it exits `2`: ask the user to unset it for these commands. The export envelope names its source, so the import needs no `--source`. A Dashboard CSV needs `--source clerk`.

To move between two different **applications**, pass `--app` as well:

```sh
clerk migrate export clerk --app app_source123 --instance prod
clerk migrate import <export-run-id> --app app_dest456 --instance prod --dry-run
```

Every command prints its target first. Read those lines back to the user before the import writes anything.

**Always name the source instance on the export.** With `--secret-key`, `--app`, `--instance` or `CLERK_SECRET_KEY`, the export runs against exactly that. Without any of them, a human gets a picker of every instance on their account, with the linked application's instances listed last and marked "(linked: usually the destination)". An agent, `--json` or `-y` run refuses with exit `2` and names the three ways to pass the source instance. An import of an export run into the instance it came from is refused too.

## What survives, and what doesn't

The `clerk` source carries more than any other, because both ends share a schema:

- Every email and phone, already split into verified and unverified
- Username, first and last name
- All three metadata blocks, each in its original place. The old app's own `external_id`, if it set one, moves to `private_metadata.clerkExternalId`, and the export warns about it: anything that looks users up by `external_id` needs updating.
- `created_at`, so users keep their original signup dates
- `legal_accepted_at`, `banned`, and the organization and self-delete permissions

**`clerk migrate export clerk` carries no passwords, TOTP secrets or backup codes.** It reads the Backend API, which returns only the `*_enabled` booleans. Only a [Clerk Dashboard user export](https://clerk.com/docs/guides/development/migrating/export-from-clerk) carries them: its CSV has `password_digest`, `password_hasher`, `totp_secret` and `backup_codes` (each user's unused backup codes as bcrypt digests joined with `|`; plaintext codes are never exported). Import it with `--source clerk`. It carries no metadata, bans, legal acceptance, organization or self-delete permissions, or `external_id`, though.

Neither export records which phone a user verifies with as a second factor, so SMS-code MFA doesn't carry over. With a Dashboard CSV, users who had no authenticator app can't use their imported backup codes until they set up MFA again.

Say this before exporting, even when no user has a password:

> `clerk migrate export clerk` can't copy passwords, authenticator apps (TOTP) or backup codes. Users who signed in with a password will need "Forgot password" on the destination, and users with two-factor authentication will need to set it up again. A Clerk Dashboard export keeps all three, but loses metadata, bans, legal acceptance, organization and self-delete permissions, and any `external_id` you set on users. Users who used SMS codes for two-factor will need to set it up again with either export.

An older CLI's coverage report counts only password users, and it warns only when some user has a password, so an instance whose users have MFA but no password gets no warning. Before importing a Dashboard CSV, turn on authenticator apps on the destination if any user has one, and backup codes if any user has them, or the checks reject those users ([checks.md](checks.md#rejected), reason 6). Backup codes can't be the only second factor, so SMS verification codes or authenticator apps must be on too. An older `clerk` binary rejects a Dashboard CSV user with exactly one unused backup code as `invalid: … expected array, received string`: run `clerk update --yes` once the user agrees, then dry-run again.

**Social sign-ins are not copied.** Enable the same providers on the destination; Clerk links a returning user by verified email.

## Rate limits and the development limit

The destination's key sets the pace, because the writes go there.

| Destination | Requests per second | User limit                                 |
| ----------- | ------------------- | ------------------------------------------ |
| Production  | 100                 | none                                       |
| Development | 10                  | **100 by default**, enforced by the checks |

Production → development hits the limit. The import's checks read the destination's user count and reject users past the headroom, which stops the import unless `--allow-partial` is passed. Clerk can raise a development instance's limit on request, and the checks use the limit Clerk reports. For a realistic copy of production in a dev instance, a subset of the file is usually the answer.

## Re-running and undoing

Every imported user carries `external_id` set to their Clerk user ID on the source instance, and `private_metadata.clerkMigrateRun` set to the import's run ID.

- **The checks reject users already in the destination**, matched on source ID, email, phone or username. A second import cannot fork a user into two accounts.
- **Re-running the same import continues it.** A partial or interrupted run resumes; a complete one prints "Already imported in run …".
- **`clerk migrate undo <run-id> --yes`** deletes exactly the users that run created. It refuses with exit `2` if the key now addresses a different instance, so pass the same `--app`/`--instance` as the import. Users who signed in since also need `--include-signed-in`, with the user's yes. See [runs.md](runs.md#undoing-an-import).

## Flow

1. Confirm which instance is the source instance and which is the destination. Ask if there is any doubt.
2. Before running anything, give the user the warning above and ask them to choose: a Dashboard CSV keeps passwords, TOTP secrets and backup codes; `export clerk` keeps metadata, bans, legal acceptance, organization and self-delete permissions, and `external_id` (as `private_metadata.clerkExternalId`). The choice is final once users are imported: a second import of the same users is rejected as already in the instance, and only `clerk migrate undo` reverses the first.
3. For `export clerk`, export from the source instance with `--instance` (and `--app`), and report the count and coverage. For a Dashboard CSV, have the user download it from the source instance and pass the file with `--source clerk`.
4. Dry-run the import against the destination and relay the checks. They catch an identifier the destination requires but the source instance did not collect.
5. Get a yes, then import with `--yes`. For a production destination, consider handing the command to the human instead.
6. Report created, failed and skipped counts from `clerk migrate runs <run-id>`.
