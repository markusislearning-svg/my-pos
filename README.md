# My POS – General-purpose PWA starter

A mobile-first point-of-sale starter for Android, iPhone, tablets and desktop. Includes product management, checkout, automatic stock deduction, sales history, CSV export, local offline queue and Supabase authentication/database.

## Project structure

```text
general-purpose-pos/
├── index.html
├── styles.css
├── app.js
├── manifest.webmanifest
├── sw.js
├── icon.svg
├── README.md
└── supabase/
    └── schema.sql
```

## 1. Create a separate Supabase project

1. Create a new project at https://supabase.com.
2. Open **SQL Editor**.
3. Run the complete contents of `supabase/schema.sql`.
4. Open **Project Settings → API** (or API Keys) and copy the Project URL and public anon/publishable key.
5. In **Authentication → Users**, create your first user.
6. Copy that user's UUID. In SQL Editor run:

```sql
update public.profiles
set role = 'admin'
where id = 'PASTE-FIRST-USER-UUID-HERE';
```

Never put the `service_role` key in this web app.

## 2. Run locally for testing

A PWA service worker requires localhost or HTTPS. You can use VS Code Live Server, or run a simple local web server if available. Open `index.html` through localhost, not by double-clicking the file. Enter the Supabase URL and public key on the connection screen, then sign in.

## 3. Publish online

You can publish the folder using GitHub Pages:
1. Create a new GitHub repository, e.g. `my-pos`.
2. Upload the contents of this folder (the `index.html` file must be at the repository root).
3. In repository **Settings → Pages**, choose deploy from the main branch and root folder.
4. Open the published HTTPS address, connect Supabase and sign in.

For a production deployment, use a custom domain/HTTPS hosting provider if desired. GitHub Pages is static hosting; database security is enforced by Supabase RLS and the checkout RPC.

## 4. Install on mobile

- Android: open the HTTPS site in Chrome → menu → **Install app** or **Add to Home screen**.
- iPhone: open the HTTPS site in Safari → Share → **Add to Home Screen**.

## Offline behavior and limitations

- The app shell is cached for loading after the first successful online visit.
- Product catalog is cached in IndexedDB.
- Offline sales are saved in IndexedDB and appear as `pending_sync`.
- When the connection returns, queued sales are sent to the atomic `pos_checkout` database function.
- The server rechecks current stock and prices. If stock has changed or is insufficient, synchronization is rejected and the sale remains pending for manual reconciliation. Do not treat a pending offline sale as a cloud-confirmed sale.
- This first version does not provide multi-device offline stock reservation, automatic conflict resolution, refunds, discounts, taxes, purchase orders, barcode-camera scanning, receipt printer drivers or real payment gateway processing. These should be added and tested before live business use.
- Local offline records are stored on the device/browser. Clearing site data, uninstalling the browser app or losing the device can remove unsynchronized sales. Sync as soon as possible and use device backups/operational controls.

## Payment handling

This version records payment method only. For GCash/Maya/card processing, integrate a regulated payment provider and use its hosted checkout/terminal flow. Never store card numbers, CVV or PIN in this app. A cashier selecting `GCash`, `Maya` or `Card` is recording the tender type, not initiating a transfer.

## Important before production

1. Add proper admin-only user management and audit logs.
2. Add returns/refunds and inventory adjustment workflows.
3. Add tax configuration and receipt requirements for your jurisdiction.
4. Add receipt printing and barcode scanner testing on target devices.
5. Test concurrent checkouts, offline conflicts and recovery.
6. Configure Supabase backups, MFA for admins, and account recovery.
7. Review local tax and receipt rules before using this for official sales records.

This is a working MVP foundation, not a certified fiscal POS or a payment processor.
