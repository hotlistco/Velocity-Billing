# Billing Automation Desktop App — Project Planning Document

> This document is the authoritative reference for this project. All development sessions should begin by reading this file. Do not make architectural decisions that contradict what is defined here without updating this document first.

---

## Product Overview

A commercially distributable desktop application for small businesses and independent contractors to automate calendar-based billing. Target users are non-technical; the GUI must be simple, intuitive, and avoid exposing technical concepts.

- **Platform:** Mac-first (Electron), with Windows support planned for a future phase
- **Distribution:** Commercially downloadable, subscription-based licensing
- **Framework:** Electron with React renderer
- **Database:** Local SQLite database per installation
- **Scheduling:** Automated weekly runs via Electron main process background timer

---

## Phase Roadmap

### Phase 1 (Current Scope)
- Google Calendar OAuth integration
- Local SQLite database for LLC, district, client, and config data
- Automated weekly calendar scrape and event parsing
- Manual mileage entry per event
- Monthly PDF bill generation per district
- Simple GUI for setup, management, and status

### Phase 2 (Future)
- Google Maps API integration for automatic mileage calculation by chaining consecutive event locations
- GenAI integration to read user emails and automatically update their Google Calendar
- PDF document import — allow users to upload a district-provided PDF roster and use GenAI to automatically parse and populate client and district records into the database, replacing manual data entry

---

## Calendar Data Model

### Source
Each user has **one Google Calendar** containing all appointments. The app connects via Google OAuth.

### Event Naming Convention
Events follow a strict naming convention that the app parses to extract client identity and billing status:

| Event Type | Title Format | Example |
|------------|-------------|---------|
| Normal appointment | `"Client Name"` or `"Client Name - Description"` | `"Jane Smith"` |
| Absentee appointment | `"Client Name - ABSENT"` | `"Jane Smith - ABSENT"` |

- The presence of `ABSENT` in the event title flags the event for absentee billing
- Client name is always the first component of the title, before any ` - ` separator

### Per-Event Data Fields
The following fields are extracted or entered for each event:

| Field | Source |
|-------|--------|
| Date | Google Calendar event |
| Start time / End time | Google Calendar event |
| Duration (hours) | Calculated from start/end time |
| Location | Google Calendar event (entered by user) |
| Client name | Parsed from event title |
| Reason for visit | Google Calendar event description (short, a few words) |
| Absent flag | Parsed from event title (`ABSENT` keyword) |
| Mileage | Manually entered (Phase 1) / auto-calculated (Phase 2) |

---

## Billing Logic

### Hourly Billing
- Billed hours = duration of the calendar event (end time minus start time)
- Applied at the client's billing rate (stored in the database per client)

### Absentee Billing
- Triggered when event title contains `ABSENT`
- Billed at a **fixed percentage of the client's hourly rate**
- The absentee percentage is stored in the config table and is adjustable over time
- Example: if hourly rate is $100/hr and absentee rate is 50%, an absent event bills at $50/hr equivalent

### Mileage (Phase 1)
- Entered manually per event or per district billing run
- Stored in the local events table
- Displayed as a line item and included in district totals on the PDF

### Mileage (Phase 2 — not in scope yet)
- Will auto-calculate driving distance between consecutive appointments using Google Maps API
- Will use the location field of each event to chain appointments in chronological order

---

## Local Database Schema

### `llc`
Stores the billing entity's own information, used in PDF headers.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER PK | |
| name | TEXT | LLC business name |
| address | TEXT | Full address |
| contact | TEXT | Phone, email, or both |

### `districts`
Organizations that employ the LLC to service their clients. One PDF is generated per district per month.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER PK | |
| name | TEXT | Organization name |
| address | TEXT | Billing address |
| billing_contact | TEXT | Name and/or email of billing contact |

### `clients`
People being serviced. Each client belongs to one district.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER PK | |
| name | TEXT | Must match calendar event title format exactly |
| district_id | INTEGER FK | References `districts.id` |
| billing_rate | REAL | Hourly rate in dollars |

### `config`
Global app configuration. Single-row table.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER PK | Always 1 |
| absentee_rate_percent | REAL | e.g. 50.0 for 50% of hourly rate |
| last_run_timestamp | TEXT | ISO datetime of last successful calendar scrape |
| calendar_id | TEXT | Google Calendar ID to scrape (usually `primary`) |

### `events`
Locally cached calendar events, updated on each weekly run.

| Column | Type | Notes |
|--------|------|-------|
| id | INTEGER PK | |
| google_event_id | TEXT | Unique ID from Google Calendar API |
| date | TEXT | ISO date (YYYY-MM-DD) |
| start_time | TEXT | ISO datetime |
| end_time | TEXT | ISO datetime |
| duration_hours | REAL | Calculated from start/end |
| location | TEXT | From calendar event |
| client_name | TEXT | Parsed from event title |
| client_id | INTEGER FK | Resolved via `clients.name` match |
| district_id | INTEGER FK | Derived from client's district |
| reason | TEXT | From event description field |
| absent | BOOLEAN | 1 if ABSENT in title, 0 otherwise |
| mileage | REAL | Manually entered (Phase 1) |
| billed_hours | REAL | duration_hours (normal) or absentee equivalent |
| billed_amount | REAL | Calculated at billing rate |

---

## PDF Output Specification

### Trigger
One PDF generated per district per month, on each weekly automated run (overwriting the previous version for that district/month).

### File Naming Convention
`[DistrictName]_[YYYY-MM].pdf`
Example: `Westside_School_District_2025-03.pdf`

### Document Structure

**Header (per PDF)**
- LLC name, address, contact info
- District name, address, billing contact
- Billing period (month and year)

**Body (chronological line items)**
All events across all clients belonging to that district, sorted by date ascending. Each row includes:
- Date
- Time (start – end)
- Client name
- Location
- Reason for visit
- Hours billed (or "ABSENT" with absentee hours noted)
- Mileage

**Footer / Totals**
- Total time serviced (hours)
- Total mileage
- (Future: total billed amount, if financial totals are added to PDF)

---

## Application Architecture

```
Electron App
├── Main Process
│   ├── SQLite database access (better-sqlite3)
│   ├── Google Calendar OAuth + API calls
│   ├── Event parsing and storage
│   ├── Billing calculation engine
│   ├── PDF generation service
│   └── Weekly background scheduler
└── Renderer Process (React)
    ├── Setup wizard (first run)
    ├── Settings screens
    │   ├── LLC info
    │   ├── District management
    │   ├── Client management
    │   └── Billing config (rates, absentee %)
    ├── Calendar sync status
    ├── Manual mileage entry
    ├── PDF preview / export
    └── Scheduler status and last-run info
```

---

## Recommended Tech Stack

| Concern | Choice | Notes |
|---------|--------|-------|
| Desktop shell | Electron | Cross-platform, Mac-first |
| Renderer UI | React | Component ecosystem, good for forms/tables |
| Database | SQLite via `better-sqlite3` | Local, zero-config, fast |
| PDF generation | `pdfkit` or `puppeteer` | TBD during implementation |
| Google Calendar | `googleapis` npm package | Official Google client |
| OAuth flow | Electron custom protocol handler | Redirect URI for desktop OAuth |
| Scheduler | Electron main process `setInterval` or `node-cron` | Weekly background timer |
| Packaging | Electron Forge or Electron Builder | macOS `.dmg`, later Windows `.exe` |

---

## Implementation Sequence

1. **Architecture and domain modeling** — finalize schema and layer boundaries
2. **Project scaffold** — initialize Electron + React, confirm local DB connectivity
3. **Settings UI** — LLC info, district/client management, billing config screens
4. **Google Calendar OAuth** — register Google Cloud app, implement OAuth flow, fetch and parse events
5. **Billing engine** — calculate hours, absentee billing, mileage aggregation
6. **PDF generation** — per-district monthly PDF with correct structure and formatting
7. **Full GUI workflow** — sync status, mileage entry, PDF preview/export, schedule settings
8. **Scheduler** — automated weekly background run
9. **Testing and packaging** — validate with real calendar data, package for macOS distribution
10. **Windows support** — Phase 1 extension

---

## Key Design Decisions and Constraints

- **Client identity is derived from the calendar event title.** The app matches the parsed client name against `clients.name` in the database. Client names in the database must exactly match the naming used in Google Calendar.
- **District is never stored on the event directly.** It is always derived from the client's `district_id`. The `district_id` column on the events table is a denormalized convenience field populated at scrape time.
- **Absentee rate is global,** not per-client. It is a percentage of whatever the individual client's hourly rate is.
- **Mileage is per-event** in the data model, even though in Phase 1 it is entered manually. This makes Phase 2 auto-calculation a drop-in replacement.
- **PDFs are regenerated weekly,** overwriting the previous version for that district/month. There is no versioning of PDFs within the app.
- **Google OAuth app must be verified** by Google for commercial distribution. Plan for this process during the distribution phase.

---

## Out of Scope (Phase 1)
- Automatic mileage calculation (Google Maps API)
- Email reading or AI-driven calendar updates
- PDF document import for client/district data (manual entry used instead; GenAI-assisted import planned for Phase 2)
- Financial invoice totals on PDF (currently totals are time and mileage only)
- Multi-calendar support
- Windows packaging
