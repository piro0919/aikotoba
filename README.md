# Aikotoba

A Firefox extension that shows your two-factor authentication codes. Click a card to copy the code and fill it into the page you have open.

Accounts are listed by service name, with the three you copied last on top.

Landing page: https://aikotoba.kkweb.io

## Install

Download the signed `.xpi` from the [latest release](https://github.com/piro0919/aikotoba/releases/latest) and open it in Firefox. Updates arrive automatically.

## Adding an account while you set it up

With the site's setup QR code fully visible in the tab, scan it with your phone as usual, then open Aikotoba and click the plus icon at the top right. The account is ready to add, so your phone and Aikotoba stay in step.

## Adding accounts from your phone

1. In Google Authenticator, choose Transfer accounts → Export accounts to show a QR code
2. In Aikotoba, click the plus icon at the top right, start the camera, and hold the phone up to it
3. Pick which of the new accounts to add — ones you already have are left out, so you can export everything each time

The camera reads a site's setup QR code too. Codes are read on your computer and nothing is sent anywhere.

To delete an account, point at its card and click ×.

## Moving from Authenticator

1. In Authenticator, open the settings (gear icon) → Backup, and download an unencrypted backup file
2. In Aikotoba, click the plus icon at the top right and pick that file
3. Delete the backup file afterwards — it holds every secret in plain text

## Development

```sh
pnpm install
pnpm build      # outputs dist/
pnpm test
pnpm typecheck
pnpm lint
```

To try it, open `about:debugging#/runtime/this-firefox`, click "Load Temporary Add-on", and pick `dist/manifest.json`.

## License

MIT
