# Aikotoba

Firefox extension that shows TOTP codes. Built to replace the "Authenticator" extension (authenticator@mymindstorm), whose list order could not be sorted.

## What it does (and only this)

- Popup: a "最近" section with the last 3 copied accounts, then every account sorted by issuer, then account name. The name-sorted list never reorders on use; that stability is the point.
- Click a card to copy its code and autofill it into the active tab (`src/autofill.ts`, always on, no setting). Only empty text/number/tel/password inputs (or ones holding an old 6/8-digit code) are candidates, picked in this order: `autocomplete="one-time-code"` → the focused input → an OTP-looking name/id (postal, coupon, promo etc. excluded) → the first non-password input. Split one-digit boxes and inputs inside iframes are not handled.
- Each card under "すべて" has a × that deletes the account after an in-place confirmation.
- The plus icon captures the visible part of the active tab (`src/page-qr.ts`) before opening the import page. If it shows a setup QR code, the import page opens with that account listed; otherwise it opens as usual.
- Import page (opened in a tab): scans QR codes with the camera (`src/scan.ts`, `src/qr.ts`) — Google Authenticator's `otpauth-migration://` export, possibly split over several codes, or a site's `otpauth://` setup code — and lists only the accounts not registered yet, to pick from. It also reads Authenticator's backup — plain JSON or the one-line `otpauth://` text export.

Grow features only when they are actually missed. Next candidate: listing accounts missing from a phone export as deletion candidates.

## Decisions

- Written from scratch, not forked. Upstream is Vue 2 + webpack and carries many features we don't want.
- TOTP uses Web Crypto directly (`src/totp.ts`), tested against RFC 6238 vectors.
- Secrets are stored as hex in `storage.local`, unencrypted. Encrypted Authenticator backups are refused on import.
- Only `totp` and `hex` entries are imported; `hotp`, `steam`, `battle` and non-SHA algorithms are skipped and counted.
- Import lives in its own tab because a Firefox popup closes when a file picker or a camera prompt opens.
- The secret alone decides whether an imported account is a duplicate, so one renamed on the phone is not added twice. The name already in Aikotoba is kept.
- Accounts added on the phone are not synced automatically (looked into on 2026-12-30). Google Authenticator offers only its own Google Account sync and QR export, and `storage.sync` does not sync on Firefox for Android. Syncing with Ente Auth would work but means switching phone apps and giving up "no network access".
- The page is captured with `activeTab`, so no extra permission is needed. The code passes to the import page through `storage.session`, which stays in memory, and is removed once read.
- QR decoding uses the `qr` package, because Firefox has no `BarcodeDetector`.
- Recent list re-renders on the next popup open, not right after a copy, so cards don't move under the cursor.

## Commands

- `pnpm build` → `dist/`
- `pnpm test`, `pnpm typecheck`, `pnpm lint` (web-ext lint on `dist/`)

## Layout

- `src/` extension source, built to `dist/` by `build.mjs` (esbuild). `assets/icon.png` is the original icon from ChatGPT; `src/icons/` are the exported sizes.
- `lp/` the landing page (Next.js + next-intl, Vercel project root). Copied from amazon-order-hide-kindle's LP and restyled with the icon's vermilion and off-white. Hero only — no feature list, by request.
- `scripts/release.mjs` AMO unlisted signing, adapted from amazon-order-hide-kindle. It talks to the AMO API directly because `web-ext sign` intermittently returns `Unknown JWT iss`.

## Release

The add-on ID is `aikotoba@piro0919` and can never change once signed.

1. Bump `version` in `src/manifest.json` (AMO never accepts the same version twice)
2. `AMO_JWT_ISSUER=... AMO_JWT_SECRET=... node scripts/release.mjs` — builds, signs, saves `web-ext-artifacts/aikotoba-X.Y.Z.xpi`, and appends the version to `lp/public/updates.json`
3. `gh release create vX.Y.Z web-ext-artifacts/aikotoba-X.Y.Z.xpi`
4. Commit and push `src/manifest.json` and `lp/public/updates.json`. The LP deploy publishes `https://aikotoba.kkweb.io/updates.json`, which installed copies poll through `update_url`

`update_link` points at the GitHub release asset, so do step 3 before step 4. Never hand-edit `update_hash`.

## Conventions

- Commit messages: English Conventional Commits, lowercase type/scope/body, no trailing period
- README and code comments in English
