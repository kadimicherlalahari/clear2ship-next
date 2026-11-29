# Clear2Ship

**Catch export paperwork mistakes before they reach customs.**

Live app: **https://clear2ship-next.vercel.app/** (no login, sample data, a 2-minute guided tour)

![Clear2Ship home](docs/screenshots/home.png)

## The problem

Small UK businesses that export to Europe lose days, and money, over paperwork:

- **One small mistake holds the goods at the border.** A 5-digit HS code, a value that doesn't add up, a missing packing list, or no proof of origin, and customs stops the shipment.
- **Mistakes are found too late.** Usually nobody notices until the carrier, the warehouse or customs says no, and by then the truck has left.
- **Nobody knows whose turn it is.** The seller, carrier, warehouse and freight forwarder all hold a piece of the job. Updates are lost in emails, and the seller often hears about a problem last.

## How Clear2Ship helps

1. **Book it the easy way.** Describe the shipment in a chat ("3 pallets of mugs to Frankfurt"), fill in a form, or upload many bookings at once from a spreadsheet.
2. **Every booking is checked straight away.** Ten export rules check it and give a clear **RED / AMBER / GREEN** result, so mistakes are caught while they're still easy to fix.
3. **Each problem is fixed right where it's shown.** It says what's wrong and how to put it right, with a box to fix it. A fix is checked before it's saved.
4. **Documents are compared with the booking.** The invoice and packing list are read and compared with the booking: quantities, value, cartons and weight.
5. **The right carrier for what matters to you.** Carriers are ranked by price, speed or reliability, with the reason for the top pick.
6. **Everyone works in one place.** The carrier, warehouse and freight forwarder each have their own page to confirm a collection, a delivery slot, the goods, or what customs said.
7. **The seller always knows what's next.** Every update becomes an alert in the app, by email and on Telegram, with the next step and a button to act on it.

What the app never does: it never sends anything to customs, never books anything by itself, and never calls a shipment "compliant". The AI only reads text and documents. Fixed rules make the decisions, and people confirm every step.

## A look inside

### 1. New booking: chat, form or Excel
Describe the shipment in your own words. It asks only for what's missing.

![New booking](docs/screenshots/new-booking.png)

### 2. Many bookings checked at once
Upload a spreadsheet and see straight away which bookings are ready and which need fixing.

![Upload results](docs/screenshots/upload-results.png)

### 3. Problems shown where they're fixed
Each problem says what's wrong, how serious it is, and how to fix it, with the box right below. The next step and who owns it stay at the top.

![Checks with fixes](docs/screenshots/checks.png)

### 4. Choosing a carrier
Carriers ranked by what matters most to the seller. If a carrier declines, the next best one is a click away.

![Carrier ranking](docs/screenshots/carrier.png)

### 5. When customs puts a shipment on hold
The seller sees customs' reason word for word and exactly what's asked for, and replies to the forwarder from the same page.

![Customs hold](docs/screenshots/customs-hold.png)

### 6. Alerts that ask for action
Carrier, delivery slot, warehouse and customs updates in one list, also sent by email and Telegram.

![Alerts](docs/screenshots/alerts.png)

### 7. A page for each partner
The warehouse answers slot requests and checks goods on arrival.

![Warehouse dashboard](docs/screenshots/warehouse.png)

The freight forwarder declares shipments and handles holds and rejections.

![Customs dashboard](docs/screenshots/forwarder.png)

## Try it

Open the [live app](https://clear2ship-next.vercel.app/) and press **Start the 2-minute tour**. It switches between the seller, carrier, warehouse, forwarder and admin for you. Every form has a **Fill sample** button. Bookings you make are visible only in your browser, and the demo resets every night.

## How it's built

### Tech stack

| Part | What we used |
|---|---|
| App | Next.js 15 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS 4, Lucide icons, hand-drawn SVG illustrations |
| Database | Neon Postgres in production. PGlite (Postgres in a local folder) when running on your machine. Same SQL schema for both. |
| AI | Google Gemini (Flash models, with backup models if one is busy) |
| Spreadsheets | ExcelJS to read uploaded bookings and build the template |
| Validation | Zod |
| Email | Resend |
| Messaging | Telegram Bot API |
| Hosting | Vercel (London region), with Vercel Cron for daily reminders and the nightly demo reset |
| Tests | Vitest, plus an end-to-end script that runs against the live app |

### Who decides what: AI reads, code decides, people confirm

This is the main design choice. In customs paperwork a confident wrong guess is worse than no answer, so each part has one job:

- **Gemini only reads.** It turns chat messages, invoices, packing lists and customs emails into fields. Every value must quote the exact words it came from, and the code drops any value it can't find in the original text. So the AI can't invent an HS code or a weight.
- **Plain code makes every decision.** Ten booking rules (HS code, declared value, origin, dates and so on), five document checks comparing the invoice and packing list with the booking, carrier ranking, statuses and alerts. Same input, same result, every time, and all of it is covered by tests.
- **People confirm what matters.** The seller confirms the booking, the carrier confirms the collection, the warehouse accepts the goods, and the forwarder confirms each customs status. The app never moves a shipment forward on a guess.
- **If Gemini is down,** the chat switches to a step-by-step form and documents can be typed in by hand. Nothing stops working.

### How a booking flows through the app

```
Chat / Form / Excel
        │
        ▼
 Gemini reads text ──► code keeps only values it can find in the text
        │
        ▼
 Rule checks R-01..R-10 ──► RED / AMBER / GREEN + a fix box for each problem
        │
        ▼
 Carrier ranking ──► seller picks a carrier ──► collection request to carrier
        │
        ▼
 Invoice + packing list uploaded ──► document checks D-01..D-05
        │
        ▼
 Warehouse slot + goods check ──► forwarder declares ──► customs status confirmed by a person
        │
        ▼
 Every change ──► timeline entry + seller alert (in app, email, Telegram)
```

### Alerts with actions

Every update for a seller becomes an alert in the app, an email and a Telegram message. When an alert needs an answer (for example "Carrier C declined, book Carrier B?"), the email and Telegram message carry a **signed link** (HMAC-SHA256, with an expiry). The link opens a confirm page, nothing happens until the seller confirms, and a link can't be used twice.

A daily cron job sends reminders: the seller after 24 hours if a problem is still open, and the admin after 48 hours.

### Demo mode

Because judges and reviewers use the live link, the app has a demo mode:

- **No login.** A role switcher at the top lets anyone act as seller, carrier, warehouse, forwarder or admin (stored in a cookie).
- **Private sandboxes.** Each browser gets its own sandbox cookie, so bookings a visitor makes are visible only to them. The sample shipments are shared.
- **Nightly reset.** A cron job puts the samples back and removes visitor bookings every night.

### Project structure

```
src/
  app/              pages (shipments, new booking, alerts, shipment page) and API routes
    api/            shipments, chat, upload-excel, alerts, act (signed links), cron jobs
  components/       UI: chat, booking form, checks panel, carrier panel, dashboards, tour
  lib/
    rules/          the export rules, document checks and carrier ranking (no AI here)
    gemini.ts       all Gemini calls, with the "must quote its source" check
    workflow.ts     documents, warehouse, customs and delivery steps
    alerts.ts       alerts, email.ts, telegram.ts, actionLinks.ts (signed links)
    db.ts           picks Neon or local PGlite
db/schema.sql       tables: shipments, items, documents, issues, alerts, events, emails...
scripts/            seed, migrate, demo reset, end-to-end test
tests/              rule, document and chat tests
```

## Run it locally

```bash
npm install
cp .env.example .env.local   # add your GEMINI_API_KEY
npm run db:seed              # load the sample shipments
npm run dev                  # http://localhost:3000
```

Everything else is optional. With no database set, it uses a local one on your machine. With no email key, emails appear in the admin **Email log** instead.
