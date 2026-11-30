<div align="center">

# 🚀 ReliefMS V2 — Smart Teacher Relief Management System

**A cloud-based school administration platform for managing teacher timetables, partial-day and unplanned absences, temporary teacher deactivations, smart conflict-free substitute matching, and printable relief reporting.**

[![Live App](https://img.shields.io/badge/Live%20App-Cloudflare%20Pages-cyan?style=for-the-badge)](https://teacher-relief-management-system.pages.dev/)
[![Interactive Demo](https://img.shields.io/badge/Interactive%20Demo-GitHub%20Pages-blue?style=for-the-badge)](https://jegathayini.github.io/Teacher-Relief-Management-System/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%26%20Auth-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)](https://supabase.com/)

</div>

---

I built **ReliefMS** to take the guesswork, paper shuffling, and scheduling mistakes out of daily substitute teacher arrangements. **Version 2** significantly expands the original release with real-world scheduling edge cases—including partial-day absences, recurring period unavailability, custom-period teacher deactivations with temporary substitute overrides, unplanned absence cascade handling, split-period conflict checks, PDF/printable reports, and an integrated **`sessionStorage`-backed interactive guest demo**.

<a id="live-application"></a>

## 🌐 Live Application & Interactive Demo

### 🚀 Full Authenticated Application

**[Launch ReliefMS — Live Application ↗](https://teacher-relief-management-system.pages.dev/)**

The production school administration portal is hosted on **Cloudflare Pages** and connects directly to **Supabase** for authenticated access (`Supabase Auth`), school-scoped **Row Level Security (RLS)**, and transactional **PostgreSQL RPC** workflows.

### 👀 Interactive Guest Demo (`sessionStorage`)

**[Launch Interactive Guest Demo ↗](https://jegathayini.github.io/Teacher-Relief-Management-System/)**  
*(Also served at `/demo` on the Cloudflare Pages deployment via `demo.html`.)*

Version 2 replaces the legacy read-only demo copy with a **fully interactive browser-only demo** powered by `sessionStorage` and seeded with fictional data (*Oakridge Valley High School*). Visitors can test real administrative workflows—creating teachers, editing 40-period timetables, recording absences and period unavailabilities, assigning substitutes, deactivating staff with period overrides, exporting daily relief PDFs, and rolling over the academic year—without logging in or affecting any database.

> ⚠️ **Demo safety notice:** The guest demo runs purely inside your browser tab using `sessionStorage` and fictional sample records. Refreshing or reloading the page automatically resets the sandbox back to its initial state. **Never enter real teacher names, school schedules, credentials, or confidential data into the public demo.**

### 💻 Source Repository

**[GitHub — Jegathayini/Teacher-Relief-Management-System ↗](https://github.com/Jegathayini/Teacher-Relief-Management-System)**

---

### 💙 Welcome to ReliefMS V2!

In many schools, arranging daily relief when teachers are away requires checking multiple paper or spreadsheet timetables, scanning who has a free period, double-checking whether someone is already assigned to another class or supervision duty, and trying to keep extra relief duties fair across the staff.

ReliefMS digitizes and centralizes this entire workflow for:

- **👩‍💼 School Administrators:** Manage staff, classes, 40-period timetables, planned/unplanned absences, temporary deactivations, relief assignments, PDF notices, and yearly transitions from one interface.
- **🏫 School Leadership:** Maintain permanent weekly timetables untouched while keeping clear daily, monthly, annual, and cumulative lifetime relief records.
- **👩‍💻 Developers:** Explore a modular React 19 + TypeScript + Tailwind CSS v4 architecture featuring a shared `SchoolDataContext`, lazy-loaded views, deterministic relief ranking logic (`reliefEngine.ts`), transactional Supabase RPCs, and a decoupled `sessionStorage` demo engine.

> 💡 **New here?** Review [What's New in Version 2](#whats-new-in-version-2) and [Core Features & Modules](#core-features-and-modules), try out the [Interactive Guest Demo](#interactive-guest-demo-detail), and follow [Installation and Configuration](#installation-and-configuration) to deploy your own instance.

---

<a id="table-of-contents"></a>

## 🧭 Table of Contents

1. [Live Application & Interactive Demo](#live-application)
2. [What's New in Version 2](#whats-new-in-version-2)
3. [Overview & Project Purpose](#overview)
4. [Core Features & Module Breakdown](#core-features-and-modules)
5. [Interactive Guest Demo Architecture (`sessionStorage`)](#interactive-guest-demo-detail)
6. [User Roles & Access Control](#user-roles)
7. [Technology Stack](#technology-stack)
8. [System Architecture & Data Flow](#system-architecture)
9. [System Workflows](#system-workflows)
10. [Repository Structure](#repository-structure)
11. [Requirements](#requirements)
12. [Installation, Setup & Deployment Guide](#installation-and-configuration)
13. [Database Schema & RPC Reference](#database-configuration)
14. [Application Usage Guide](#application-usage)
15. [Security & Privacy](#security-and-privacy)
16. [Testing & Verification](#testing)
17. [Troubleshooting](#troubleshooting)
18. [Customization](#customization)
19. [Limitations & Roadmap](#limitations-and-roadmap)
20. [Contributing & Feedback](#contributing)
21. [Acknowledgements](#acknowledgements)
22. [Author](#author)

---

<a id="whats-new-in-version-2"></a>

## 🆕 What's New in Version 2

Compared to the initial Version 1 release, **Version 2** strengthens every major part of the scheduling engine, database layer, reporting suite, and public demo experience:

| Area | Version 1 Baseline | Version 2 Upgrade |
|---|---|---|
| 👀 **Guest Demo** | Separate static/duplicated demo folder (`reliefms-guest-demo/`) | Integrated **`sessionStorage`-backed interactive demo** (`frontend/src/demo/`) with fictional *Oakridge Valley High School* seed data, automatic reset on page reload, and automated GitHub Pages deployment |
| 🧑‍🏫 **Teacher Deactivation** | Simple active/inactive toggle | **Custom-period deactivations** (`date_range`, `month`, or `annual`) with per-lesson **temporary substitute overrides** (`TeacherDeactivationModal.tsx`) backed by atomic PostgreSQL RPCs |
| 📋 **Absence Granularity** | Full-day absence recording | **Period-level & partial-day absences** (`P1–P8` selection with Full Day, First Half, and Second Half presets) plus **Teacher Period Unavailability** (`date`-specific or `weekly` recurring blocks) |
| 🚨 **Unplanned Reliefs** | Manual step-by-step handling across pages | Dedicated **Unplanned Absences & Relief** screen (`UnplannedReliefs.tsx`) handling unexpected absences, affected classes, and replacement of any relief duties the newly absent teacher was holding |
| 🔀 **Split Periods & Conflicts** | Basic timetable & relief collision check | Full **split-period detection** (multiple classes/teachers in the same slot) and real-time **relief conflict detection** (`isReliefConflict`) with one-click substitute replacement |
| 📄 **PDF & Print Reports** | Printable summary tables | **Daily Relief PDF export** (`dailyReliefPdf.ts` via dynamic `jsPDF` import) plus **Monthly & Annual Teacher Reports** (`printTeacherReport.ts`) |
| ⚡ **Frontend Architecture** | Per-page fetching | Shared **`SchoolDataContext`**, **`React.lazy` + `Suspense`** route code-splitting, strict **Oxlint** setup, and consolidated `frontend/` codebase |
| 🗄️ **Cloud Schema & RPCs** | Core tables & functions | Idempotent `backend/cloud_setup.sql` adding `teacher_unavailability`, `teacher_deactivations`, `teacher_deactivation_overrides`, `academic_year_state`, RLS policies, and transactional RPCs |

### 🔍 Key Version 2 Enhancements in Detail

1. **Interactive `sessionStorage` Demo (`frontend/src/demo/`):**
   - Visitors can exercise the full 7-page interface directly from `demo.html` or GitHub Pages without creating an account or connecting to Supabase.
   - Changes persist across navigation within the session via `sessionStorage` key `reliefms_demo_session_v1`, and cleanly reset to the initial seed dataset on every full browser load, reload, or back-forward cache restore (`pageshow`).
2. **Teacher Deactivation with Temporary Timetable Overrides:**
   - When a teacher goes on extended leave (e.g., medical leave, training, maternity leave, or annual sabbatical), administrators can deactivate them for a **date range**, **calendar month**, or **academic year** without deleting or overwriting their permanent weekly timetable.
   - During deactivation, the modal (`TeacherDeactivationModal.tsx`) evaluates all affected scheduled lessons across that exact date window and suggests non-conflicting substitutes per slot. Upon reactivation, `reactivate_teacher_with_restore` restores active status and closes temporary overrides cleanly.
3. **Period-Level Unavailability (`date` & `weekly`):**
   - Teachers who are on campus but unavailable during specific periods (due to exam supervision, department meetings, co-curricular duties, or administrative blocks) can have `TeacherUnavailability` rules recorded for either a **specific ISO date** or a **weekly recurring weekday**.
   - The relief suggestion engine automatically excludes these periods when recommending substitutes.
4. **Atomic-Style Unplanned Absence Cascade (`UnplannedReliefs.tsx`):**
   - If a teacher is suddenly unavailable—even if they were already assigned to cover another teacher's classes earlier that day—**Unplanned Absences & Relief** resolves both:
     1. Unassigned scheduled lessons on that teacher's own timetable.
     2. Existing relief duties where that teacher was listed as the substitute, allowing instant reassignment.
   - Before saving, the page refreshes live school data, re-validates timetable slots and substitute eligibility against `reserved` preview assignments, records the absence, creates new relief assignments, and updates replacements while clearly reporting exact progress if any step fails.
5. **Split-Period & Real-Time Conflict Intelligence (`reliefEngine.ts`):**
   - Detects split-period classes (where multiple teachers teach different groups of the same class during the same period) so assignments target the exact absent teacher's lesson rather than treating the whole class slot as blocked.
   - Evaluates existing assignments via `isReliefConflict` across 7 live checks: teacher active status, active deactivation on that date, partial/full-day absence, period unavailability, regular timetable duty, another relief assignment at the same slot, and active deactivation override duty.
6. **On-Demand PDF & Printable Administrative Reports:**
   - **Daily Relief PDF (`dailyReliefPdf.ts`):** Lazily loads `jsPDF` on click (keeping initial page load fast) and builds an A4 landscape report displaying school name, date, weekday, total count, and a clean sorted table (`Period`, `Class`, `Subject`, `Absent Teacher`, `Relief Teacher`).
   - **Monthly & Annual Teacher Reports (`printTeacherReport.ts`):** Generates formatted HTML print reports summarizing per-teacher absences, absent periods, relief duties covered, and cumulative lifetime relief counts for any selected month or academic year (`2000–2200`).

---

<a id="overview"></a>

## 🌟 Overview & Project Purpose

When a teacher is absent from school—whether planned in advance or reported unexpectedly that morning—administrators have to act quickly to make sure no classroom is left unattended:

1. Check the absent teacher's weekly timetable to identify every teaching period needing cover.
2. Check which periods are actually affected (full day vs. morning/afternoon half vs. selected periods).
3. Identify teachers who are free during each period, active, not absent themselves, not committed to recurring/date-specific non-teaching duties, and not already covering another class or extended leave override.
4. Check whether the newly absent teacher was already assigned to substitute for someone else that day.
5. Distribute relief duties fairly so the same few teachers are not overloaded.
6. Keep permanent weekly timetables clean while recording temporary substitutions and generating daily PDF sheets for notice boards or staff distribution.

**ReliefMS V2 solves this problem end to end** in one purpose-built web workspace.

### 🎯 Project Goals

- Digitize teacher profiles, subjects, grade/class structures, and 40-period weekly timetables.
- Support both **planned absences** and **urgent unplanned reliefs**.
- Handle **partial-day absences**, **period-level unavailability**, and **extended teacher deactivations with overrides**.
- Prevent double-bookings and highlight scheduling conflicts in real time.
- Promote fair relief distribution using daily load, cumulative lifetime totals, and subject matching.
- Generate downloadable **Daily Relief PDFs** and printable **Monthly / Annual Summary Reports**.
- Provide an authentic, zero-setup **interactive `sessionStorage` demo** so schools and developers can explore every feature safely.

---

<a id="core-features-and-modules"></a>

## ✨ Core Features & Module Breakdown

<a id="1-teacher-management"></a>

### 👩‍🏫 1. Teacher Management & Custom Deactivations (`Teachers.tsx`, `TeacherDeactivationModal.tsx`)

- **Profile & Subject Directory:** Add, edit, search, and delete teacher records along with the list of subjects each teacher is qualified to teach.
- **Active / Inactive Status Control:** Filter active vs. inactive teachers cleanly across all scheduling modules.
- **Custom-Period Deactivation Modal:**
  - Choose between **`date_range`** (start & end dates), **`month`** (full calendar month selector), or **`annual`** (rest of the academic year).
  - Preview all of the teacher's regular timetable slots that fall within the deactivation window.
  - Assign temporary **override substitutes** per scheduled lesson using `getDeactivationModalSuggestions`, which checks conflicts across the entire date range and prevents double-booking any substitute.
- **Safe Reactivation:** Reactivate a teacher at any time via `reactivateTeacherWithRestore`, preserving historical audit details while closing active temporary overrides.

<a id="2-timetable-management"></a>

### 📅 2. Timetable & Grade/Class Management (`Timetables.tsx`, `GradeClassManager.tsx`, `timetableEditing.ts`)

- **School Grade & Class Configuration:** Manage grades (e.g., Grade 9, Grade 10, Grade 11) and individual class sections (e.g., `Grade 10 A`, `Grade 11 Science`) in `GradeClassManager.tsx`.
- **5-Day × 8-Period Grid (40 Periods/Week):** Covers Monday through Friday, Periods `1` to `8`.
- **Guided 40-Period Wizard:** Tracks each teacher's weekly timetable completion progress out of 40 periods, allowing administrators to record both teaching lessons and explicit **free periods**.
- **Lesson Editing & Split-Period Support:** Edit or delete individual timetable entries with validation in `timetableEditing.ts`, preventing accidental teacher double-bookings while supporting **split periods** (multiple teachers teaching parallel groups for the same class slot).

<a id="3-absence-and-unavailability"></a>

### 📋 3. Planned Absences & Period Unavailability (`Absences.tsx`)

- **Flexible Period Selection:** Record absences for any subset of Periods `1–8` with one-click presets for **Full Day (1–8)**, **First Half (1–4)**, and **Second Half (5–8)**.
- **Date & Weekly Recurring Unavailability:** Record `TeacherUnavailability` entries for a **specific date** (`scope: "date"`) or a **recurring weekday** (`scope: "weekly"`) with custom reasons (e.g., *Science Lab Inventory*, *Exam Invigilation*, *Staff Meeting*).
- **Real-Time Lesson Impact Preview:** Selecting a teacher and date immediately highlights affected lessons and overlapping unavailability periods.

<a id="4-unplanned-reliefs"></a>

### 🚨 4. Unplanned Absences & Relief Cascade (`UnplannedReliefs.tsx`)

- Designed specifically for urgent morning call-outs or mid-day emergencies.
- Automatically separates duties into three clear panels:
  1. **Scheduled Lessons Needing Relief** (unassigned classes from the teacher's regular timetable).
  2. **Existing Relief Duties Requiring Replacement** (cases where the newly absent teacher was already scheduled to cover for someone else).
  3. **Lessons With Existing Relief Assignments** (already covered lessons, flagging any conflict if the substitute is unavailable).
- Validates every selection against live data and reserves selected substitutes sequentially in memory (`reserved`) before writing the absence, new relief assignments, and replacements.

<a id="5-smart-relief-matching"></a>

### 🤖 5. Smart Relief Suggestion & Conflict-Free Matching Engine (`reliefEngine.ts`, `ReliefAssignments.tsx`)

- **Strict Eligibility Filtering:** `getReliefSuggestions` automatically excludes any teacher who:
  - Is marked inactive or is the absent teacher themselves.
  - Has an active deactivation covering that date (`getActiveDeactivationForTeacherOnDate`).
  - Has an absence overlapping that date and period (`isTeacherAbsentDuringPeriod`).
  - Has a date-specific or weekly unavailability overlapping that period (`isTeacherUnavailableDuringPeriod`).
  - Has a regular scheduled lesson on their weekly timetable at that day and period.
  - Already holds another relief assignment at that date and period.
  - Is actively covering a temporary deactivation override slot at that day and period (`isTeacherCoveringOverrideOnDate`).
- **Fairness-First Ranking Order:** Eligible teachers are deterministically sorted by:
  1. **Lowest relief count on that date** (`reliefCount` ascending).
  2. **Lowest cumulative lifetime relief count** (`totalReliefCount` ascending, incorporating pending preview selections).
  3. **Subject match** (`subjectMatch` prioritized when workloads tie).
  4. **Alphabetical teacher name** (tie-breaker).
- **Live Conflict Detection & One-Click Replacement:** On `ReliefAssignments.tsx`, existing assignments are continuously checked with `isReliefConflict`; if a previously assigned substitute becomes absent, unavailable, or deactivated, the assignment is highlighted in red so administrators can pick a clean replacement immediately.

<a id="6-dashboard-and-reports"></a>

### 📊 6. Dashboard, Daily PDF Export & Full School Summary (`Dashboard.tsx`, `FullSummary.tsx`, `dailyReliefPdf.ts`, `printTeacherReport.ts`)

- **Operational Dashboard:** Displays active teacher count, today's absences, pending cover lessons, completed assignments, conflict warnings, and quick-action navigation.
- **Daily Relief PDF Download:** One-click A4 landscape PDF generation via `downloadDailyReliefPdf` (using `jsPDF` loaded dynamically on demand), sorted cleanly by period, class, and absent teacher.
- **Searchable Full School Summary:** Five tabbed datasets (**Teachers**, **Absence Records**, **Relief Records**, **Period Unavailability**, **Relief Counts**) with instant keyword filtering across names, dates, classes, subjects, and reasons.
- **Printable Monthly & Annual Reports:** Open a clean print-ready teacher summary report (`printTeacherReport.ts`) breaking down each teacher's absences, total absent periods, relief duties completed, and lifetime cumulative count.

<a id="7-academic-year-management"></a>

### 🗓️ 7. Academic Year Management (`AcademicYearManager.tsx`)

- Displays the active academic year and start date (`academic_year_state`).
- Supports guided year rollover (`rolloverAcademicYear`) protected by an explicit typed confirmation (`RESET <NewYear>`) to prevent accidental resets.
- Transitions year-scoped operational data for the new academic year while preserving teacher profiles and **cumulative lifetime relief counts** across years.

> **Rollover note:** Always verify academic-year rollover behavior on a backup or in the guest demo before executing it in a live production school environment.

---

<a id="interactive-guest-demo-detail"></a>

## 👀 Interactive Guest Demo Architecture (`sessionStorage`)

Rather than maintaining a separate static copy of the app, Version 2 integrates a faithful interactive demo right inside `frontend/src/demo/` (`demo.html`):

| File | Responsibility |
|---|---|
| `frontend/demo.html` | Standalone HTML entry mounting `src/demo/main.tsx` at `#demo-root` |
| `frontend/src/demo/main.tsx` | Calls `resetDemoSession()` on load and listens to browser `pageshow` (`event.persisted`) so reloads and back/forward restores always start from a clean demo state |
| `frontend/src/demo/demoSeed.ts` | Generates realistic, fictional **Oakridge Valley High School** data (3 grades, 6 classes, 10 teachers, sample timetables with split periods, sample absences, period unavailabilities, an active deactivation with override, and lifetime counts) anchored around the visitor's current local date |
| `frontend/src/demo/demoStorage.ts` | Implements all CRUD, unavailability, deactivation/reactivation, replacement, and academic-year rollover operations directly against `sessionStorage` (`reliefms_demo_session_v1`) |
| `frontend/src/demo/demoHelpers.ts` | Mirrors `reliefEngine.ts` suggestion ranking, split-period checks, and conflict detection cleanly for the demo state |
| `frontend/src/demo/DemoApp.tsx` | Full 7-tab interactive admin UI mirroring the live application, plus a clear demo banner and manual **Reset Demo Data** button |
| `frontend/src/demo/DemoDeactivationModal.tsx` | Mirrors `TeacherDeactivationModal.tsx` for testing custom-period deactivations and substitute overrides inside the browser |

**Why `sessionStorage` + auto-reset on reload?**
- Visitors can freely test every mutation (adding teachers, creating absences, assigning reliefs, testing deactivations, downloading PDFs, even running an academic-year reset) without polluting shared state or requiring authentication.
- Refreshing the browser tab (`F5` / `Cmd+R`) immediately restores the clean *Oakridge Valley High School* dataset so every walkthrough starts fresh.

---

<a id="user-roles"></a>

## 👥 User Roles & Access Control

| Capability | Authenticated School Admin | Guest Demo Visitor |
|---|:---:|:---:|
| Sign in with Supabase Auth | Yes | No login required |
| Read/write live school PostgreSQL data | Yes (scoped by `school_admins`) | No (`sessionStorage` only) |
| Manage teachers, subjects & grades/classes | Yes | Yes (fictional data) |
| Manage 40-period timetables & split periods | Yes | Yes (fictional data) |
| Deactivate teachers & set override substitutes | Yes (transactional RPC) | Yes (session-local) |
| Record full/partial absences & unavailability | Yes | Yes (session-local) |
| Run Unplanned Absences & Relief cascade | Yes | Yes (session-local) |
| Assign & replace relief teachers | Yes | Yes (session-local) |
| Export Daily Relief PDF & print reports | Yes | Yes |
| Execute academic-year rollover | Yes | Yes (session-local) |

In the live application, authorization is enforced at the database layer using Supabase Auth (`auth.uid()`), `school_admins` membership checks, Row Level Security (RLS) policies, and `SECURITY DEFINER` RPC validations—not merely in client UI code.

---

<a id="technology-stack"></a>

## 🛠️ Technology Stack

| Layer | Technology | Version / Role |
|---|---|---|
| Frontend Framework | **React** | `^19.3.1` — Component UI, hooks, `React.lazy` & `Suspense` |
| Type System | **TypeScript** | `~6.0.3` — Strict static typing across pages, services & engine |
| Build Tooling | **Vite** | `^8.3.4` — Multi-entry bundler (`index.html` + `demo.html`) |
| Styling | **Tailwind CSS** | `^4.3.3` (`@tailwindcss/vite`) — Dark-slate & cyan responsive UI |
| PDF Export | **jsPDF** | `^4.2.1` — Dynamically imported A4 landscape daily PDF export |
| Linter | **Oxlint** | `^1.88.0` — Fast static analysis across `frontend/src` |
| Backend & Auth | **Supabase** | `@supabase/supabase-js ^2.109.0` — Auth, PostgreSQL, RLS, RPCs |
| SQL & Legacy/Test Backend | **PostgreSQL & Python** | `backend/cloud_setup.sql` + pytest test suite (`Flask`/`psycopg`) |
| Full App Hosting | **Cloudflare Pages** | Production hosting (`_redirects` for `/`, `/demo`, `/demo/`) |
| Demo Hosting & CI/CD | **GitHub Pages + GitHub Actions** | Automated standalone demo builds via `deploy-demo-pages.yml` |

---

<a id="system-architecture"></a>

## 🏗️ System Architecture & Data Flow

ReliefMS V2 decouples UI pages cleanly into shared context, service APIs, pure scheduling utilities, and separate production vs. demo entrypoints:

```text
                        Browser Client
                               |
          +--------------------+--------------------+
          |                                         |
          v                                         v
  Production Entry (index.html)             Demo Entry (demo.html)
      src/main.tsx -> App.tsx               src/demo/main.tsx -> DemoApp.tsx
          |                                         |
          v                                         v
   Supabase Auth Gate                       Automatic sessionStorage Reset
   & SchoolDataContext                      (resetDemoSession on reload)
          |                                         |
          v                                         v
   Lazy-Loaded Pages (7 Views)              Integrated 7-Tab Demo UI
   Dashboard | Teachers | Timetables        DemoDeactivationModal + Same
   Absences  | Relief   | Unplanned         PDF / Print Report Utilities
   FullSummary                                      |
          |                                         v
          v                                 demoStorage.ts + demoHelpers.ts
  services/api.ts + reliefEngine.ts                 |
          |                                         v
          v                                 Browser sessionStorage
  Supabase Client (@supabase/supabase-js)   ("reliefms_demo_session_v1")
          |
   +------+------+
   |             |
   v             v
Supabase      PostgreSQL + RLS + Transactional RPCs
 Auth         (schools, school_admins, teachers, timetables,
               absences, teacher_unavailability,
               teacher_deactivations, teacher_deactivation_overrides,
               relief_assignments, academic_year_state)
```

### Key Architectural Patterns

- **Shared Context (`SchoolDataContext.tsx`):** Centralizes core school state (`schoolName`, `teachers`, `timetables`, `unavailabilities`, `deactivations`, `lifetimeCounts`, `grades`) so switching between pages does not re-fetch static/semi-static data unnecessarily, while exposing `refreshCoreData(force)` for mutation sync.
- **Pure Deterministic Engine (`utils/reliefEngine.ts`):** Isolates date validation, weekday mapping, deactivation range matching, period unavailability checks, conflict detection, and fairness ranking into pure TypeScript functions reusable across both pages and verification checks.
- **Conditional Dual-Entry Vite Config (`frontend/vite.config.ts`):** Supports building both `index.html` + `demo.html` together for Cloudflare Pages (`VITE_DEMO_ONLY` unset) or building **only** `demo.html` with a custom `VITE_BASE_PATH` for GitHub Pages (`VITE_DEMO_ONLY=true`).

---

<a id="system-workflows"></a>

## ⚙️ System Workflows

### 1. Daily Relief & Conflict Resolution Flow

```text
Administrator Selects Date -> Loads Absences, Timetables, Unavailability & Deactivations
                                        |
                                        v
                        Identifies Affected Lessons for Date
                     (Respecting Split Periods & Partial Periods)
                                        |
                                        v
                      Runs getReliefSuggestions() per Slot
             (Excludes Busy, Absent, Unavailable, Deactivated, Override)
             (Sorts by Daily Load -> Lifetime Load -> Subject Match)
                                        |
                                        v
                Checks Existing Assignments with isReliefConflict()
               (Flags Conflicts & Enables One-Click Replacement)
                                        |
                                        v
            Saves Assignment -> Updates Counts -> Exports Daily Relief PDF
```

### 2. Unplanned Absence Cascade Flow

```text
Select Teacher + Date + Periods (P1–P8)
        |
        +---> Finds Scheduled Lessons Needing Relief
        +---> Finds Existing Relief Duties Where Teacher Was Substitute
        |
        v
Select Substitutes (With Real-Time Preview Reservation to Prevent Double-Booking)
        |
        v
Confirm & Save -> Refreshes Live State -> Re-Validates -> Saves Absence + Assignments + Replacements
```

### 3. Custom-Period Teacher Deactivation Flow

```text
Teachers Page -> Click Deactivate -> Choose Type (Date Range / Month / Annual)
        |
        v
Lists Teacher's Weekly Lessons Falling Within Window
        |
        v
Select Substitute Overrides per Slot (Validated Across Full Date Range)
        |
        v
Executes deactivate_teacher_with_overrides() RPC -> Permanent Timetable Preserved
```

---

<a id="repository-structure"></a>

## 📁 Repository Structure

```text
Teacher-Relief-Management-System/
│
├── .github/
│   └── workflows/
│       └── deploy-demo-pages.yml            # CI/CD workflow deploying demo.html to GitHub Pages
│
├── backend/
│   ├── app.py                               # Legacy Flask backend server
│   ├── auth.py                              # Legacy authentication module
│   ├── auth_middleware.py                   # Request authentication middleware
│   ├── cloud_operations.py                  # Cloud DB operational helpers
│   ├── cloud_setup.sql                      # V2 PostgreSQL schema, RLS policies & RPCs
│   ├── database.py                          # SQLite/database abstraction
│   ├── postgres_database.py                 # PostgreSQL connection utilities
│   ├── school_access.py                     # School-level access verification
│   ├── requirements.txt                     # Python dependencies (Flask, psycopg, PyJWT, etc.)
│   ├── test_auth_middleware.py              # Auth middleware unit tests
│   ├── test_cloud_api.py                    # Cloud API tests
│   ├── test_cloud_teachers.py               # Cloud teacher endpoint tests
│   ├── test_postgres.py                     # PostgreSQL connectivity tests
│   ├── test_real_auth.py                    # Auth integration tests
│   ├── test_school_access.py                # School access boundary tests
│   ├── test_school_teachers.py              # School-scoped teacher tests
│   └── test_teacher_isolation.py            # Multi-school teacher isolation tests
│
├── frontend/
│   ├── public/
│   │   ├── _redirects                       # Cloudflare Pages routes (/demo -> /demo.html, /* -> /index.html)
│   │   ├── og-image.png                     # Social sharing OpenGraph image
│   │   ├── reliefms.svg                     # App favicon & brand icon
│   │   └── robots.txt                       # Public crawler directives
│   ├── src/
│   │   ├── components/
│   │   │   ├── AcademicYearManager.tsx      # Academic-year overview & RESET confirmation rollover
│   │   │   ├── GradeClassManager.tsx        # Grade and class section CRUD UI
│   │   │   └── TeacherDeactivationModal.tsx # Date-range/month/annual deactivation & override selector
│   │   ├── context/
│   │   │   └── SchoolDataContext.tsx        # Global shared school data provider & cache refresh
│   │   ├── demo/
│   │   │   ├── DemoApp.tsx                  # Complete 7-page interactive demo UI
│   │   │   ├── DemoDeactivationModal.tsx    # Demo modal for temporary deactivation & overrides
│   │   │   ├── demoHelpers.ts               # Pure relief matching & conflict checks for demo state
│   │   │   ├── demoSeed.ts                  # Fictional Oakridge Valley High School dataset
│   │   │   ├── demoStorage.ts               # sessionStorage read/write/reset & CRUD operations
│   │   │   └── main.tsx                     # Demo React entrypoint with automatic reload reset
│   │   ├── lib/
│   │   │   └── supabase.ts                  # Supabase JS client initialization
│   │   ├── pages/
│   │   │   ├── Absences.tsx                 # Planned full/partial absences & period unavailability
│   │   │   ├── Dashboard.tsx                # Live daily summary cards, conflicts & PDF download
│   │   │   ├── FullSummary.tsx              # 5-tab school database viewer + Monthly/Annual print reports
│   │   │   ├── Login.tsx                    # Supabase Auth sign-in screen
│   │   │   ├── ReliefAssignments.tsx        # Relief matching, conflict detection, replacement & PDF
│   │   │   ├── Teachers.tsx                 # Teacher CRUD, subject assignment & deactivation triggers
│   │   │   ├── Timetables.tsx               # 40-period wizard, schedule editor & split-period display
│   │   │   └── UnplannedReliefs.tsx         # Urgent absence recording + relief duty replacement flow
│   │   ├── services/
│   │   │   ├── api.ts                       # Supabase queries, mutations, and RPC wrappers
│   │   │   └── timetableEditing.ts          # Timetable validation & edit helpers
│   │   ├── types/
│   │   │   └── index.ts                     # TypeScript interfaces (Teacher, TimetableEntry, Absence, etc.)
│   │   ├── utils/
│   │   │   ├── dailyReliefPdf.ts            # jsPDF A4 landscape daily relief report generator
│   │   │   ├── printTeacherReport.ts        # Print window HTML generator for Monthly/Annual reports
│   │   │   └── reliefEngine.ts              # Core relief suggestion, override & conflict engine
│   │   ├── App.tsx                          # Authenticated layout shell, navigation & lazy routes
│   │   ├── index.css                        # Tailwind CSS v4 import & base styles
│   │   └── main.tsx                         # Main app React entrypoint
│   ├── demo.html                            # Interactive guest demo HTML entrypoint
│   ├── index.html                           # Production app HTML entrypoint
│   ├── .oxlintrc.json                       # Oxlint configuration
│   ├── package.json                         # NPM scripts & dependencies
│   ├── package-lock.json
│   ├── README.md                            # Frontend Vite notes
│   ├── tsconfig.json
│   ├── tsconfig.app.json
│   ├── tsconfig.node.json
│   └── vite.config.ts                       # Multi-entry Vite configuration with VITE_DEMO_ONLY support
│
├── supabase/
│   ├── .gitignore
│   └── config.toml                          # Supabase CLI local configuration
│
├── .gitignore
└── README.md
```

---

<a id="requirements"></a>

## 📋 Requirements

- **Node.js `20+` or `22+`** and **npm**
- **Git**
- A **Supabase account and project** *(only needed for the full authenticated cloud application; not needed to run or deploy the standalone `sessionStorage` demo)*
- A modern desktop or mobile web browser
- *(Optional)* **Python `3.11+`** for running backend verification scripts inside `backend/`

---

<a id="installation-and-configuration"></a>

## 🚀 Installation, Setup & Deployment Guide

### 🔹 Step 1 — Clone the repository and install dependencies

```bash
git clone https://github.com/Jegathayini/Teacher-Relief-Management-System.git
cd Teacher-Relief-Management-System/frontend
npm install
```

---

### 🔹 Step 2 — Option A: Run the Interactive Demo Locally (Zero Backend Needed)

Start the Vite dev server:

```bash
npm run dev
```

Open **`http://localhost:5173/demo.html`** in your browser to interact with the full `sessionStorage` demo immediately.

To test the standalone GitHub Pages demo build locally:

```bash
VITE_DEMO_ONLY=true VITE_BASE_PATH=/Teacher-Relief-Management-System/ npm run build
npm run preview
```

---

### 🔹 Step 3 — Option B: Configure Supabase for the Full Application

1. Create a new project in [Supabase](https://supabase.com/).
2. Ensure your base school schema (`schools`, `school_admins`, `teachers`, `grades`, `classes`, `timetables`, `absences`, `relief_assignments`, `academic_year_state`, and school relief count views/functions) is created in PostgreSQL.
3. Open the **Supabase SQL Editor** and execute **`backend/cloud_setup.sql`**. This idempotent script configures:
   - Default `academic_year_state` rows for existing schools.
   - `public.teacher_unavailability` with period/scope constraints and admin RLS policies.
   - `public.teacher_deactivations` and `public.teacher_deactivation_overrides` with date/teacher constraints and admin RLS policies.
   - `public.deactivate_teacher_with_overrides(...)` and `public.reactivate_teacher_with_restore(...)` transactional RPCs.
4. Create an administrator user in **Supabase Auth** and link their `user_id` to your school in `public.school_admins`.

---

### 🔹 Step 4 — Configure Frontend Environment Variables

Create `frontend/.env` (never commit this file):

```env
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_publishable_or_anon_key
```

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Your Supabase Project URL (Settings -> API) |
| `VITE_SUPABASE_ANON_KEY` | Public anon/publishable client key for the Supabase frontend client |

---

### 🔹 Step 5 — Lint, Type-Check, Build, and Preview

From inside `frontend/`:

```bash
# Run Oxlint checks
npm run lint

# TypeScript check + production build (builds index.html and demo.html into dist/)
npm run build

# Preview production output locally
npm run preview
```

---

### 🔹 Step 6 — Production & Demo Deployment

#### 1. Full App on Cloudflare Pages
- **Root directory:** `frontend`
- **Build command:** `npm run build`
- **Build output directory:** `dist`
- **Environment variables:** Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Cloudflare Pages project settings.
- `frontend/public/_redirects` automatically handles `/demo` -> `/demo.html` and SPA fallback routing.

#### 2. Standalone Demo on GitHub Pages
- Already automated via `.github/workflows/deploy-demo-pages.yml` on every push to `main`:
  - Runs `npm ci` inside `frontend/`.
  - Builds with `VITE_DEMO_ONLY=true` and `VITE_BASE_PATH=/${{ github.event.repository.name }}/`.
  - Copies `demo.html` to `index.html`, `demo/index.html`, and `404.html`, adds `.nojekyll`, and deploys to GitHub Pages.
- In GitHub repository **Settings -> Pages**, set **Source** to **GitHub Actions**.

---

<a id="database-configuration"></a>

## 🗄️ Database Schema & RPC Reference

All school operational records are partitioned by `school_id` and guarded by RLS policies verifying membership in `public.school_admins`.

### 📚 Key Tables & Constraints

| Table | Purpose & Key Validations |
|---|---|
| `schools` & `school_admins` | Identifies each school and maps `auth.uid()` administrator accounts |
| `teachers` | Stores teacher name, taught `subjects`, and `active` flag |
| `grades` & `classes` | Grade levels and class sections used in timetable slots |
| `timetables` | 5-day (`Monday`–`Friday`) × 8-period (`1`–`8`) weekly lessons |
| `teacher_unavailability` | Period blocks with `scope IN ('date', 'weekly')`, `periods <@ ARRAY[1..8]` |
| `teacher_deactivations` | `period_type IN ('date_range', 'month', 'annual')`, `start_date <= end_date` |
| `teacher_deactivation_overrides` | Per-lesson substitute mappings; enforces `absent_teacher_id <> substitute_teacher_id` |
| `absences` | Teacher absences by date, optional reason, and specific `absent_periods` |
| `relief_assignments` | Daily confirmed substitute assignments linked to `absent_teacher_id` and `relief_teacher_id` |
| `academic_year_state` | Tracks current academic `year` and `start_date` per school |

### 🔒 Transactional PostgreSQL RPCs (`backend/cloud_setup.sql`)

- **`deactivate_teacher_with_overrides(p_teacher_id, p_period_type, p_start_date, p_end_date, p_month_label, p_reason, p_overrides)`**:
  - Verifies authenticated `school_admins` access for the teacher's `school_id`.
  - Closes any stale active deactivation rows for the teacher.
  - Inserts the new deactivation record and validates/inserts each slot override atomically.
- **`reactivate_teacher_with_restore(...)`**:
  - Marks the teacher active again and closes active overrides cleanly while keeping historical records intact.

---

<a id="application-usage"></a>

## 🧑‍💼 Application Usage Guide

1. **Sign In (`Login.tsx`):** Authenticate with your Supabase administrator credentials (or launch `/demo` / the GitHub Pages demo to explore immediately).
2. **Set Up Grades, Classes & Teachers (`Timetables.tsx` / `Teachers.tsx`):** Add grades/classes via `GradeClassManager`, register teachers with their taught subjects, and complete each teacher's 40-period weekly timetable using the guided wizard.
3. **Record Unavailabilities (`Absences.tsx`):** Log any recurring weekly non-teaching duties or date-specific commitments under Period Unavailability.
4. **Manage Extended Leave (`Teachers.tsx` -> Deactivate):** Use the Custom Deactivation modal to set a date range, month, or academic year leave period and assign override substitutes without touching permanent timetables.
5. **Arrange Daily or Unplanned Relief (`Absences.tsx`, `ReliefAssignments.tsx`, `UnplannedReliefs.tsx`):**
   - For planned absences, record the absence on **Absences** (full day or selected periods) and assign ranked substitutes on **Relief Assignments**.
   - For sudden absences, use **Unplanned Absences & Relief** to record the absence, cover scheduled classes, and replace existing relief duties from one screen.
6. **Export & Print (`Dashboard.tsx`, `ReliefAssignments.tsx`, `FullSummary.tsx`):**
   - Download the **Daily Relief PDF** for staff distribution.
   - Review searchable historical tabs and print **Monthly** or **Annual** teacher workload summaries.
7. **Academic-Year Transition (`AcademicYearManager.tsx`):** At the end of a school year, type `RESET <NewYear>` to advance the academic year while preserving teacher profiles and lifetime relief totals.

---

<a id="security-and-privacy"></a>

## 🔐 Security & Privacy

- **Client Environment Keys:** `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are client-side keys required to talk to Supabase; never rely on hiding UI controls alone—always enforce permissions in PostgreSQL RLS policies and RPC `auth.uid()` checks.
- **No Secrets in Git:** Keep `.env`, `.env.local`, `.env.*.local`, service-role keys, and database credentials completely out of version control.
- **Public Demo Isolation:** `demoStorage.ts` never reads from or writes to Supabase; it operates strictly in `sessionStorage` with fictional school data.
- **Pre-Production Review:** Before entering real school records, review your Supabase RLS policies, administrator account ownership, backup schedules, and institutional privacy policies. A functional build is not a substitute for an independent security audit.

---

<a id="testing"></a>

## 🧪 Testing & Verification

### Automated Checks (Frontend)

Run inside `frontend/`:

```bash
npm run lint     # Oxlint static check across src/
npm run build    # TypeScript compilation (tsc -b) + Vite bundle
```

### Backend Verification (`backend/`)

Python/pytest checks exist in `backend/` covering auth middleware, teacher isolation, school access, PostgreSQL queries, and cloud APIs (`test_auth_middleware.py`, `test_cloud_api.py`, `test_cloud_teachers.py`, `test_postgres.py`, `test_real_auth.py`, `test_school_access.py`, `test_school_teachers.py`, `test_teacher_isolation.py`).

### Recommended Functional Verification Checklist

| Area | What to Verify |
|---|---|
| **Auth** | Sign in with valid admin credentials, refresh persistence, sign out |
| **Teachers & Deactivation** | Create/edit teacher; test `date_range`, `month`, and `annual` deactivation + overrides + reactivation |
| **Timetables** | Complete 40-period wizard; add/edit lessons; verify split-period tagging and duplicate blocking |
| **Absences & Unavailability** | Record partial-day (`P1–P4`, `P5–P8`, custom periods) absences and `date` / `weekly` unavailability |
| **Relief Engine** | Confirm busy/absent/unavailable/deactivated/override teachers are filtered out and ranked by fairness |
| **Unplanned Cascade** | Mark a teacher who holds an existing relief duty absent and confirm replacement flows cleanly |
| **Conflict Detection** | Make an assigned relief teacher unavailable/absent and verify the red conflict alert + replacement UI |
| **PDF & Reports** | Download Daily Relief PDF (`jsPDF`) and generate Monthly / Annual print summaries |
| **Interactive Demo** | Mutate records in `demo.html`, export PDF, and confirm refreshing the tab resets `sessionStorage` |

---

<a id="troubleshooting"></a>

## 🔧 Troubleshooting

| Symptom | Likely Cause | Resolution |
|---|---|---|
| Blank screen or auth error on production load | Missing/incorrect `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY` | Check `frontend/.env` locally or Cloudflare Pages environment variables and rebuild |
| Deactivation or unavailability actions fail | V2 SQL migrations not applied | Run `backend/cloud_setup.sql` in the Supabase SQL Editor |
| No relief suggestions returned for a period | All teachers busy, absent, unavailable, deactivated, or on override | Inspect timetables, active deactivations, and period unavailability records for that date/period |
| Existing relief shows conflict alert | Assigned substitute was later marked absent, unavailable, or deactivated | Select a new eligible substitute in the conflict replacement dropdown on `ReliefAssignments` |
| GitHub Pages demo returns 404 on assets | Wrong Vite `base` path | Build demo with `VITE_DEMO_ONLY=true` and `VITE_BASE_PATH=/<repo-name>/` (handled in `deploy-demo-pages.yml`) |
| Demo edits disappear on reload | Expected `sessionStorage` auto-reset behavior | `demo/main.tsx` intentionally resets `reliefms_demo_session_v1` on page load/reload to keep each demo walkthrough clean |

---

<a id="customization"></a>

## 🎨 Customization

- **School Days & Periods:** Customize weekdays or the 8-period grid across `reliefEngine.ts`, `Timetables.tsx`, `Absences.tsx`, `UnplannedReliefs.tsx`, and `backend/cloud_setup.sql` check constraints.
- **Suggestion Weighting:** Adjust ranking rules (daily load vs. lifetime load vs. subject match) in `frontend/src/utils/reliefEngine.ts` and `frontend/src/demo/demoHelpers.ts`.
- **PDF & Print Formatting:** Update typography, layout, headers, or columns in `frontend/src/utils/dailyReliefPdf.ts` and `frontend/src/utils/printTeacherReport.ts`.
- **Demo Seed Content:** Customize the fictional school name, classes, teachers, and preloaded schedules in `frontend/src/demo/demoSeed.ts`.

---

<a id="limitations-and-roadmap"></a>

## 🗺️ Limitations & Roadmap

### 🚧 Current Limitations
- Designed around single-school administrative logins (`school_admins` per school).
- Suggestion accuracy depends on keeping teacher timetables, period unavailabilities, and deactivation overrides accurate.
- Academic-year rollover should always be verified against a backup before running on live school records.
- No formal third-party penetration test or security audit is claimed.

### 💡 Planned Future Improvements
- Automated browser end-to-end tests (Playwright / Vitest) covering `reliefEngine.ts` and full UI flows.
- Multi-role access (e.g., read-only teacher portal alongside administrator controls).
- CSV/Excel bulk import for initial teacher lists and 40-period timetables.
- Visual workload analytics charts and optional staff notification digests.

---

<a id="contributing"></a>

## 🤝 Contributing & Feedback

Contributions, suggestions, and bug reports are always welcome!

1. Fork the repository and create a branch (`git checkout -b feature/my-improvement`).
2. Make your changes inside `frontend/` and verify `npm run lint && npm run build`.
3. Test all affected screens (including the interactive demo) using **fictional data only**.
4. Open a Pull Request or [GitHub Issue](https://github.com/Jegathayini/Teacher-Relief-Management-System/issues) with clear reproduction steps and non-sensitive screenshots.

> **Privacy reminder:** Never include real teacher names, school timetables, API keys, or login credentials in public issues or pull requests.

---

<a id="acknowledgements"></a>

## 🙏 Acknowledgements

Built with appreciation for the open-source communities behind **React, TypeScript, Vite, Tailwind CSS, Supabase, jsPDF, Oxlint, Cloudflare Pages, and GitHub Pages**.

---

<a id="author"></a>

## 👩‍💻 Author

**Jegathayini Thiruchchelvam**

- GitHub: [@Jegathayini](https://github.com/Jegathayini)
- Repository: [Teacher-Relief-Management-System](https://github.com/Jegathayini/Teacher-Relief-Management-System)
- Full Application: [ReliefMS Live](https://teacher-relief-management-system.pages.dev/)
- Interactive Guest Demo: [Explore ReliefMS Demo](https://jegathayini.github.io/Teacher-Relief-Management-System/)

---

<div align="center">

### 🎓 ReliefMS V2 — Smart Teacher Relief Management System

**Making school relief management smarter, fairer, and more resilient.** 🚀

</div>
