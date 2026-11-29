# Lekka — distributor management

Stock, GST billing, payments and outstanding (who owes whom) for FMCG distributors.
Next.js 16 · TypeScript · PostgreSQL · Prisma · Tailwind.

## Run it

```bash
pnpm install
cp .env.example .env          # set DATABASE_URL and SESSION_SECRET
createdb lekka_dev
pnpm db:migrate               # create tables
pnpm db:seed                  # optional demo data
pnpm dev
```

Demo login (after seeding): `demo@lekka.test` / `demo12345`

## Tests

```bash
createdb lekka_test           # once
pnpm test
```

Tests run against `lekka_test`, never your real database. They cover GST maths, purchases,
FEFO sales, cartons, cancelling, payments, stock adjustments, business isolation, login limits
password reset, email confirmation, product edit rules and two sales at the same moment.
**Run them before every push.**

## Security

- Login: 5 wrong passwords per email (or 30 per IP) in 15 minutes → blocked for 15 minutes.
- Sign-up: at most 5 per IP per hour. New accounts must confirm their email within 3 days
  (a banner reminds them; after that the app asks them to confirm before continuing).
- Old login attempts and expired links are cleaned up automatically.
- Password reset: single-use link, expires in 30 minutes, only a hash is stored. Set
  `RESEND_API_KEY` in production; locally the email is printed in the server log.
- Changing or resetting a password logs that user out on every other device.
- Removing a member from a business logs them out immediately.

## How it's built

| Folder | What lives there |
|---|---|
| `prisma/schema.prisma` | Database tables. **Read the rules at the top before changing it.** |
| `src/lib/services/` | Business logic: purchases, sales (FEFO stock allocation), payments. All run inside DB transactions. |
| `src/app/actions/` | Server Actions: validate form input with zod, call services. |
| `src/lib/queries.ts` | Read-side helpers: balances, stock, stock value. |
| `src/app/(app)/` | Logged-in screens. `src/app/(auth)/` login and signup. |
| `src/components/` | UI. `invoice-form.tsx` is the sale/purchase bill editor. |

Core rules:
- **Multi-tenant:** every query filters by `session.businessId` from `requireSession()`. Never trust an id from the browser without checking it belongs to that business.
- **Money is integer paise.** Convert only with `toPaise` / `formatINR` in `src/lib/money.ts`.
- **Ledgers are append-only.** `StockMovement` drives stock and `LedgerEntry` drives party balances (debit = they owe us, credit = we owe / they paid). To correct something, add a reversing entry; never edit or delete.
- **Fixing mistakes:** cancelling a bill or payment marks it `CANCELLED` and adds opposite stock and ledger rows. A purchase can't be cancelled once its stock has been sold. A stock count mismatch becomes an `ADJUSTMENT` movement with a reason. Only OWNER/ADMIN can cancel or adjust.
- **Units:** stock is always counted in the product's base unit (`unit`, a GST UQC like PAC/PCS/BTL). A product may have a bigger `caseUnit` (CTN/BOX) with `packSize` base units each. Bill lines store the unit they were billed in plus `unitFactor`, so "3 CTN" moves 3 × packSize from stock.
- **Product suggestions:** `src/lib/catalogue.ts` holds ready-made products, categories (with suggested HSN + GST 2.0 rates), brands and units for the Add Product form. Rates are suggestions; distributors should confirm with their CA.
- **FEFO:** sales take stock from the batch that expires first, with row locks so two bills can't sell the same stock.

## Roadmap

- [x] Cancel sales invoices, purchase bills and payments (reversing entries, reason + who + when)
- [x] Stock adjustment against physical count, with reasons and history
- [x] Sales returns / credit notes (partial, good vs damaged/expired)
- [ ] Expiry returns to supplier (debit notes)
- [x] Staff roles enforced per action; invite users by email; switch businesses
- [ ] Audit log
- [x] Business settings (address, GSTIN, invoice prefix, bank/UPI, terms) and printable A4 GST invoice
- [ ] Logo on invoice
- [ ] UPI QR / payment link on invoice; WhatsApp Business API for automatic reminders
- [ ] Schemes engine (buy X get Y, slab discounts) applied automatically
- [x] Monthly GST reports (GSTR-1 tables, HSN B2B/B2C, docs, purchases, 3B estimate) with CSV export
- [ ] GSTR-1 JSON upload file, e-invoice and e-way bill through a GST provider
- [x] Vitest suite for money, stock, returns, GST reports, team and auth
- [ ] Playwright for the bill flow
- [ ] Salesman mobile app (React Native / Expo) with offline orders
- [ ] Postgres row-level security as a second safety net for tenancy
