# Delta sync from this PC

Delta India only accepts API keys from whitelisted Indian IP addresses, so the
hosted site can't sync Delta. This PC (and/or your Mac) does it every 15
minutes and writes to the live database.

- Settings: `.env.sync` in the repo root (production database + encryption key). Secret: never commit, email or paste it.
- Run once by hand: `npm run delta:sync`
- Change the Delta key: `npm run delta:key` (you type the key and secret; the secret stays hidden)
- Scheduled task: "Ledgerline Delta sync" (Task Scheduler), runs `run-sync-hidden.vbs` 2 minutes after sign-in, then every hour, only when a network is up.
- Log: `logs/delta-sync.log`
- Stop it: `Unregister-ScheduledTask -TaskName "Ledgerline Delta sync" -Confirm:$false`

On a Mac: `zsh scripts/mac/install-sync.sh` (see the comments in that file).
If your home IP changes, update the whitelisted IP on the Delta key.
