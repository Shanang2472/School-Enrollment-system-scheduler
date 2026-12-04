# ISIMS Phase 0 System Audit

Audit date: 2026-12-04
Application: SAIS / ISIMS
Database: `school_management`
Runtime observed: XAMPP PHP, MySQL/MariaDB

This is a read-only system audit. No application code or database structure was changed.

## 1. Executive Summary

The project is a functioning React/Vite and PHP/PDO school management application. It has strong coverage for student, section, teacher, schedule, settings, SF5, SF7, Master Class List, import, and certificate workflows. The main blocking issue for an ISIMS upgrade is security: authentication is only enforced in the React UI, API endpoints are unauthenticated, CORS is permissive, and the returned authentication token is not stored or validated.

The live database currently contains:

| Table | Records |
|---|---:|
| users | 1 |
| teachers | 38 |
| sections | 67 |
| students | 511 |
| schedules | 297 |
| subjects | 0 |
| settings | 37 |

The live database does not contain `sf5_imports`, although `api/sf5_imports.php` and SQL scripts reference it. Any work with SF5Repository must first verify and add that table through an approved migration.

No live orphan references were detected in the checked relationships:

- sections.adviserId -> teachers.id: 0 orphaned
- students.sectionId -> sections.id: 0 orphaned
- schedules.sectionId -> sections.id: 0 orphaned
- schedules.teacherId -> teachers.id: 0 orphaned

## 2. Existing Architecture

```text
Browser / React 19 + TypeScript
            |
            | JSON and multipart HTTP
            v
PHP REST-style endpoints in /api
            |
            | PDO
            v
MySQL/MariaDB school_management
```

Supporting services:

- Vite serves the React application and proxies `/api`.
- `db.ts` centralizes frontend API calls.
- `App.tsx` owns authentication, current module, school year, and branding state.
- `types.ts` contains core data types and a K-12 subject helper.
- Gemini schedule generation is implemented in `api/generate_schedule.php`.
- jsPDF, SheetJS, and Papa Parse provide report/import/export functionality.

## 3. Module Inventory

| Module | Status | Evidence |
|---|---|---|
| Authentication UI | Existing, insecure | Login accepts hard-coded `admin/password` and stores localStorage |
| Database login API | Partial | Password verify exists, but token is not persisted or validated |
| Dashboard | Existing, needs expansion | Enrollment, section, teacher, grade, gender, and chart metrics |
| Teachers Registry | Existing | CRUD, search/filter, printing, and personnel fields |
| Teaching Load | Existing, limited | Registry/load presentation and import; no normalized assignment model |
| Sections | Existing | CRUD, adviser, room, shift, capacity, status, school-year filtering |
| Students / master list | Existing | CRUD/import, LRN, grade, section, enrollment status, promotions fields |
| Class schedules | Existing | CRUD, school-year filtering, time/day records |
| AI schedule generation | Existing | Gemini integration and schedule conflict prompt |
| SF5 report | Existing | Promotion/report functionality |
| SF5 repository | Existing but data table missing live | Frontend/API and SQL scripts exist; live `sf5_imports` table absent |
| SF7 report | Existing | Teacher advisory/personnel report |
| Master Class List | Existing | Section roster/class list view |
| Certificate of Enrollment | Existing | Certificate generation |
| Data import | Existing | Spreadsheet/student/teacher/section import workflows |
| System settings | Existing | Key/value settings and logo upload |

## 4. Database Inventory

### Live tables

- `users`: administrator/adviser/principal account records
- `teachers`: personnel master file
- `sections`: grade-level and school-year sections
- `students`: learner records and basic promotion fields
- `schedules`: section, subject, teacher, time, day, and school-year assignments
- `subjects`: empty live table for a subject catalog
- `settings`: application and report configuration

### Live relationships

```text
users

teachers
  1 <-- 0..* sections.adviserId
  1 <-- 0..* schedules.teacherId

sections
  1 <-- 0..* students.sectionId
  1 <-- 0..* schedules.sectionId

students

schedules

subjects

settings
```

The live tables use indexes but not database-enforced foreign-key constraints. Application code is responsible for referential integrity.

### Live schema observations

- `students` has SF5/Kinder fields but no normalized year-to-year enrollment history.
- `sections` and `students` are school-year filtered.
- `teachers` has personnel details and availability JSON text.
- `schedules` has JSON text for days.
- `subjects` is present but empty.
- `users` has password and role fields but no account status, reset, session, or audit metadata.
- `sf5_imports` is absent live and must not be assumed to exist.

## 5. API Inventory

| Endpoint | Methods | Current operations |
|---|---|---|
| `/api/auth.php` | POST | Database login and password verification |
| `/api/teachers.php` | GET, POST, PUT, DELETE | Teacher CRUD |
| `/api/students.php` | GET, POST, PUT, DELETE | Student CRUD and batch operations |
| `/api/sections.php` | GET, POST, PUT, DELETE | Section CRUD |
| `/api/schedules.php` | GET, POST, PUT, DELETE | Schedule CRUD/batch operations |
| `/api/settings.php` | GET, POST, PUT, DELETE | Settings and logo uploads |
| `/api/sf5_imports.php` | GET, POST, PUT, DELETE | SF5 repository persistence |
| `/api/generate_schedule.php` | POST | Gemini-assisted schedule generation |
| `/api/delete_duplicates.php` | DELETE | Destructive duplicate-section cleanup |

The API uses PDO prepared statements for most SQL operations, but has no shared authentication or authorization middleware.

## 6. Security Audit

### Critical

1. `App.tsx` accepts a localStorage session without server validation.
2. `LoginPage.tsx` contains a hard-coded `admin/password` credential path.
3. `api/auth.php` creates an unauthenticated random token but does not persist or validate it.
4. Every ordinary CRUD endpoint accepts direct unauthenticated requests.
5. CORS is configured with `Access-Control-Allow-Origin: *`.
6. Destructive duplicate cleanup has no permission check.

### High

1. Gemini key handling requires `.env.local`, but the API disables SSL peer verification.
2. Logo upload stores paths based on user input and has no authentication.
3. Error responses from some endpoints expose database or server details.
4. Role values exist, but no role permissions or route-level enforcement exist.
5. No account status, login monitoring, password reset, session expiry, or token revocation exists.
6. No audit log is present for critical enrollment, student, teacher, or settings changes.

### Medium

1. No centralized API request authentication helper exists in `db.ts`.
2. Frontend catches and converts some operations to empty arrays or silent success behavior.
3. Input validation is inconsistent; enum and cross-table values are not validated centrally.
4. File upload validation should verify extension and MIME consistency and enforce an upload allowlist.
5. Some destructive operations can be called directly over the network.

## 7. Feature Status

### Existing and verified

- Student, teacher, section, schedule, settings, and dashboard CRUD/read workflows
- School-year filtering for core records
- K-12 subject helper in frontend
- SF5/SF7 and certificate report pages
- Bulk import and export foundations
- PDF and spreadsheet generation libraries

### Existing but needs improvement

- Authentication and authorization
- Teaching-load normalization
- Dashboard analytics and role-specific views
- Section occupancy and historical tracking
- Student/SF5 field synchronization
- Duplicate and orphan prevention
- API error handling
- Production-safe file uploads

### Incomplete

- Attendance
- Grade/assessment encoding
- Curriculum/subject management
- Promotion workflow
- Transfer and withdrawal
- Parent/student portals
- Library
- Health and nutrition
- Guidance and counseling
- Announcements and notifications
- Academic history and permanent record
- SF1, SF2, SF3, SF4, SF6, SF8, SF9, and SF10
- Audit logs and session management

## 8. Reusable Components

The upgrade should reuse:

- React page/component structure
- `App.tsx` module and school-year state
- `db.ts` as the API service foundation
- Existing PHP PDO CRUD patterns
- Existing `types.ts` domain types
- Existing schedule and subject helper logic
- Existing SF5/SF7/report PDF implementations
- Existing import parsers
- Existing settings and branding implementation
- Existing live student, teacher, section, schedule, and settings records

Do not duplicate these modules. Extend and normalize them.

## 9. Database Changes Required

Database changes must be staged in approved migrations.

### Phase 1 foundation

- Create `sf5_imports` if absent
- Add session/token or server-session support
- Add `users` fields for account status and password reset
- Add a generic `audit_logs` table
- Add role/permission tables or a documented permission matrix
- Add foreign-key constraints only after orphan and data-type cleanup
- Add composite unique constraints for natural identifiers
- Add indexes for school year, grade, section, teacher, status, and LRN queries

### Phase 2 student expansion

- Parent/guardian entities
- Student documents
- Admission/application records
- Enrollment history
- Transfer and withdrawal records
- Emergency and extended student profile fields

### Phase 3 academic management

- Normalize subject catalog from the live subject table
- Grade-level/section/subject curricula
- Teacher subject assignments
- Teaching-load hours and conflict constraints

### Phase 4 onward

- Attendance and monthly summaries
- Assessment and grade components
- Grade approval and locking
- Promotion/completion history
- School form records
- Library, health, guidance, document request, announcements, and portal entities

All migrations must be backward-compatible, idempotent where practical, and include rollback or data-preservation notes.

## 10. Data Preservation Plan

Before structural migration:

1. Export the live database with `mysqldump`.
2. Export record counts and key identifiers.
3. Save a copy of the existing SF5 and report assets.
4. Snapshot `settings`, `students`, `teachers`, `sections`, and `schedules`.
5. Verify school-year values remain unchanged.
6. Verify LRN uniqueness and duplicates before adding constraints.
7. Add new columns with nullable defaults.
8. Backfill in batches and log affected records.
9. Do not repurpose or delete existing IDs.
10. Preserve existing SF5Repository imports by creating `sf5_imports` only after checking backups and SQL migrations.

## 11. Proposed Upgrade Architecture

Keep the existing stack:

```text
React/Vite
  -> authenticated db.ts API client
  -> centralized PHP auth/permission middleware
  -> validated PDO repositories
  -> incremental MySQL migrations
  -> audit logging
```

Recommended additions:

- `api/bootstrap.php` or shared PHP auth/session helper
- `api/permissions.php` or role-policy helper
- Server-side sessions or hashed opaque tokens stored in the database
- Central response/validation helpers
- Centralized frontend API error handling
- Migration runner and migration log
- Backup/export utility
- Read-only audit log

Do not replace React, PHP/PDO, or MySQL without explicit approval.

## 12. Safest Implementation Sequence

1. Approve and install `sf5_imports` migration, then verify repository functionality.
2. Implement server-side authentication and logout.
3. Persist and validate sessions/tokens.
4. Protect every API endpoint with authentication.
5. Introduce role and permission enforcement.
6. Add account status and login monitoring.
7. Add audit logs for critical operations.
8. Centralize validation and error handling.
9. Add foreign keys and referential-integrity cleanup only after live data validation.
10. Expand subject and teaching-load models.
11. Add student profile and enrollment history.
12. Implement attendance.
13. Implement grading and assessment.
14. Expand DepEd forms and report cards.
15. Implement promotion and academic history.
16. Implement school services and portals.
17. Perform security, migration, workflow, responsive, and production testing.

## 13. Phase 0 Findings Summary

**Implemented:** core registry, enrollment, section, schedule, SF5, SF7, certificate, settings, import, and dashboard modules.

**Partial:** authentication, SF5 repository, teaching load, subject catalog, schedule generation, and role separation.

**Missing:** attendance, grading, academic history, transfer/withdrawal, portals, library, guidance, health, notifications, full DepEd forms, and audit controls.

**Immediate upgrade priority:** fix authentication and API authorization before adding modules.

## 14. Phase 1 Implementation Status

Approved on 2026-12-04 and implemented:

- Database backup: `phase1_pre_migration_backup.sql`
- Idempotent migration: `migrate_phase1_security.php`
- Server-side PHP sessions with revocation records
- Login, session validation, logout, account lockout, login monitoring, and admin password reset API
- Protected CRUD/report/AI endpoints
- Role checks for ADMIN, PRINCIPAL, and ADVISER
- Audit logging for login/logout and critical create, update, delete, import, settings, and schedule operations
- Live `sf5_imports`, `user_sessions`, and `audit_logs` tables created
- Frontend login changed from hard-coded credentials/localStorage to the database authentication API
- Frontend session restored from the server and logout revokes the server session

Validation:

- Phase 1 migration completed successfully
- All PHP API files pass `php -l`
- Frontend production build passes
- Unauthenticated CRUD requests return HTTP 401
- Branding endpoint remains available for the pre-login login page
