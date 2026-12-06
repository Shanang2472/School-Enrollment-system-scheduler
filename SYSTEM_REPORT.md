# School Enrollment and SF7 Management System

## 1. Document Purpose

This report describes the current implementation of the School Enrollment and SF7 Management System found in this workspace. It is based on the React frontend, PHP API, SQL schema and migrations, configuration files, imported DepEd records, and supporting scripts.

**Report date:** December 4, 2026  
**Application name in the database:** Enrollment Management System  
**Application short name:** SAIS  
**Configured application version:** v2.0.4-stable  

---

## 2. System Summary

The system is a web-based school administration application for:

- Managing enrollment records
- Assigning students to grade levels and sections
- Managing teachers and adviser assignments
- Recording teaching loads
- Creating manual or AI-assisted class schedules
- Producing SF5 promotion/retention reports
- Maintaining an SF5 repository
- Producing SF7 advisory reports
- Building the Master Class List
- Printing Certificates of Enrollment
- Importing CSV and Excel records
- Configuring system names, school-year settings, logos, report headers, and certificate information

The project is intended to run as a React/Vite application served through XAMPP, with PHP endpoints connecting to a MySQL database.

---

## 3. Technology Stack

### 3.1 Frontend

- React 19
- React DOM 19
- TypeScript 5.8
- Vite 6
- Tailwind CSS 3
- Recharts
- SheetJS / XLSX
- Papa Parse
- jsPDF and jsPDF-AutoTable

The frontend entry point is `index.tsx`. `App.tsx` controls authentication state, selected module, school-year selection, branding, and top-level rendering.

### 3.2 Backend

- PHP
- PDO
- MySQL/MariaDB
- Gemini API integration for AI schedule generation

PHP endpoints are stored in `api/`. Database credentials are configured in `api/db.php`.

### 3.3 Development and Runtime

- Vite development server on port 3000
- Vite proxies `/api` requests to the XAMPP local project directory
- XAMPP Apache for PHP
- XAMPP MySQL/MariaDB for persistent data

---

## 4. Main Architecture

```text
React/Vite Frontend
        |
        | JSON / HTTP
        v
PHP API in /api
        |
        | PDO
        v
MySQL database: school_management
```

The frontend uses `/api` as its API base and communicates through `db.ts`. Operations include teacher, student, section, schedule, settings, and SF5 repository CRUD.

Data is grouped by school year in the following main entities:

- Teachers
- Sections
- Students
- Schedules
- SF5 imports
- Settings

The system does not use React Router. It uses an internal `currentTab` state and renders the selected page component directly.

---

## 5. Module Catalog

## 5.1 Authentication and Session

**Frontend implementation:** `components/LoginPage.tsx`

Features:

- Animated login page
- System name and tagline loaded from settings
- Optional system logo
- Username and password form
- Loading and success states
- Invalid-login message
- Browser `localStorage` session
- Confirmation dialog before logout

The frontend currently accepts the hard-coded credentials `admin / password`. It creates a local session when those credentials are submitted and does not call `api/auth.php`.

**Backend authentication API:** `api/auth.php`

The backend authentication endpoint can verify a database user with PHP password hashing and return a random token, but the current login page does not use it. The token is not stored or validated by subsequent API requests.

### Authentication implications

- The login page is a demonstration or prototype-level frontend gate.
- The `users` table and PHP authentication endpoint exist.
- User roles exist in the database and frontend types.
- API authorization and role enforcement are not implemented on ordinary CRUD endpoints.
- A user can potentially bypass the React login and access API endpoints directly.
- API endpoints should not be considered production-secure until session or token verification is added.

---

## 5.2 Dashboard

**Page:** `pages/Dashboard.tsx`

The dashboard loads the current school year's students and sections together with all teachers.

Displayed metrics include:

- Total enrolled students
- Pending/draft student count
- Total sections
- Active teacher count
- Assigned advisers versus sections
- Male and female enrolled totals
- Students grouped by grade level

The dashboard includes a bar chart for enrollment distribution and navigation shortcuts to sections and other modules.

The dashboard treats students with `enrollmentStatus = ENROLLED` as officially enrolled. Records marked `DRAFT` are counted separately.

---

## 5.3 Teachers Registry

**Page:** `pages/TeachersPage.tsx`  
**API:** `api/teachers.php`

The Teachers Registry is the faculty master file.

### Teacher fields

- Employee ID
- Full name
- First, middle, and last name
- Gender
- Fund source
- Position
- Nature of appointment
- Appointment status
- Adviser eligibility
- Specialization
- Degree
- Baccalaureate degree
- Major
- Minor
- Post-graduate qualification
- Learning areas
- Other qualifications
- Years in service
- Availability
- Date of appointment
- Date of birth

### Features

- Add, edit, and delete teachers
- Search and filter the registry
- Adviser eligibility selection
- Detailed personnel information
- Print the teacher registry
- Bulk delete support
- Import of personnel records

Appointment statuses include:

- Regular Permanent
- Provisional
- Substitute
- Contractual

---

## 5.4 Teaching Load

**Page:** `pages/TeachingLoadPage.tsx`

This module presents teacher information and teaching-load-related records for review and maintenance.

Features include:

- Teacher data entry and editing
- Search and filtering
- Bulk selection
- Bulk delete
- Print-ready teaching-load content
- Loading and grouping of teacher records

Teaching-load import processing is also available in `ImportPage.tsx`, allowing schedule and subject-load data to be brought in from spreadsheet sources.

---

## 5.5 Sections Management

**Page:** `pages/SectionsPage.tsx`  
**API:** `api/sections.php`

The Sections module manages section records for a selected school year.

### Section fields

- Section name
- Grade level
- School year
- Adviser
- Room
- AM or PM shift
- Capacity
- Status

### Features

- Create, edit, and delete sections
- Assign advisers
- Filter sections by grade level or search text
- Assign rooms and shifts
- View section occupancy
- Drag-and-drop student assignment
- Drag-and-drop student grouping
- Move drafts into sections
- Auto-sectioning
- Unenroll all students from a section
- Delete duplicate sections
- Print section profiles
- Bulk deletion of draft students
- Show enrolled and draft students separately

Adviser candidates are selected from teachers marked as adviser eligible.

---

## 5.6 Enrollment Master List

**Page:** `pages/StudentsPage.tsx`  
**API:** `api/students.php`

This module manages student enrollment records.

### Student fields

- Student ID
- Learner Reference Number
- First name
- Last name
- Gender
- Grade level
- School year
- Assigned section
- Previous section
- Enrollment date
- General average
- Action taken
- Did-not-meet-expectations information
- Kindergarten standard score
- Kindergarten interpretation
- Kindergarten appraisal
- Enrollment status
- Import batch

### Features

- Add, edit, and delete students
- School-year filtering
- Grade-level and section filtering
- Search
- Print the enrollment list
- Record male/female totals
- Auto-sectioning
- Import student candidates
- Batch enrollment saving
- Support for enrolled and draft statuses
- Promotion and grade-level advancement logic

The database uses a unique constraint on the combination of LRN and school year, allowing one student record for the same LRN in separate school years.

---

## 5.7 Class Schedule Management

**Page:** `pages/SchedulePage.tsx`  
**API:** `api/schedules.php`, `api/generate_schedule.php`

The schedule module supports AM and PM schedules, predefined time slots, manual editing, schedule previews, printing, PDF export, and Excel export.

### Schedule fields

- Schedule ID
- Section
- Subject
- Teacher
- School year
- Start time
- End time
- Active weekdays

### Manual features

- Matrix-based schedule view
- Grade and section filtering
- AM/PM shift selection
- Add or edit a schedule cell
- Quick section creation
- Manual schedule entry
- Delete individual schedule records
- Print schedule
- Export schedule matrix to PDF
- Export schedule matrix to Excel
- Detect conflicts in the frontend

The schedule page uses subject codes and colors, including:

- ADVISORY
- Filipino
- English
- Mathematics / MATH
- Science / SCI
- Araling Panlipunan / AP
- MAPEH
- EsP
- TLE / EPP
- Recess or break entries

### Predefined schedule time slots

The frontend contains separate AM and PM time-slot structures. Imported or manually entered schedule records can be displayed in a matrix-like timetable for each section.

---

## 5.8 AI-Assisted Schedule Generation

**Frontend method:** `db.generateAISchedules()`  
**Backend:** `api/generate_schedule.php`

The system sends teacher, section, subject, time-slot, and shift information to Google's Gemini API.

The generation prompt requests:

- A schedule for every required subject
- Exactly one teacher per subject per section
- Matching based on specialization or learning areas
- Conflict-free teacher assignments
- No more than six classes per teacher per day
- Adviser preference for at least one subject in the advisory section
- JSON output with section, subject, teacher, start time, and end time

The current model configured is `gemini-2.5-flash`.

The Gemini key is read from `.env.local` outside the web document root or a process environment variable. It is not built into the frontend.

### AI generation limitations

- Schedule correctness depends on the model response.
- The backend does not independently prove that every resulting schedule is conflict-free.
- The frontend performs conflict checks and editing, but final validation remains important.
- API responses are returned directly as JSON.
- Network or API failures are handled by HTTP error responses.
- The backend code bypasses SSL certificate verification for local cURL calls.

---

## 5.9 SF5 Promotion Report

**Page:** `pages/SF5Report.tsx`

SF5 is a major report module for promotion and retention data.

### Grade-level support

The module supports:

- Kindergarten
- Grade 1 through Grade 12 in the frontend type definitions
- Standard and Kindergarten-specific report templates
- Grade 1 and higher promotion information

The SQL dump also contains enum values for Kindergarten through Grade 9. Higher grade levels should be verified against the deployed database structure because frontend and database validation may differ.

### Student promotion fields

- General average
- Action taken
- Did not meet expectations
- Kindergarten standard score
- Kindergarten interpretation
- Kindergarten appraisal
- Previous grade level
- Previous section
- Promotion destination
- Draft or enrolled status
- Import batch

### Features

- Select a section
- View male and female promotion rosters
- Edit promotion fields
- Import SF5 CSV or Excel files
- Detect Kindergarten and standard report formats
- Map source previous sections to destination sections
- Apply all previous-section mappings
- Preview imported records before saving
- Undo imports
- Manually save promotion records
- Transfer students to the next grade as drafts
- Batch unenrollment
- Batch deletion of drafts
- Drag and drop assignment by gender
- Auto-sectioning
- Summary totals
- Manual summary overrides
- Print
- Export to CSV
- Export to XLSX
- Export to PDF
- Save report settings

Promotion statuses in the frontend include:

- Promoted
- Conditional
- Retained
- Grade 1 Ready
- Needs Intervention

SF5 reporting includes summary counts by gender and status as well as progress bands.

---

## 5.10 SF5 Repository

**Page:** `pages/SF5Repository.tsx`  
**API:** `api/sf5_imports.php`

The repository stores raw SF5 import records for later review and recovery.

### Stored fields

- Filename
- Grade level
- Section
- School year
- Raw tabular data
- Import date

### Features

- Filter imports by school year
- Filter by grade level or section
- Search by filename
- Open and view import details
- View Kindergarten or standard report layouts
- Edit repository rows
- Add or remove table rows
- Save edits
- Delete imports
- Migrate records to student records
- Parse embedded table headers

Imported data is stored as JSON text in the `sf5_imports.data` column. The API can return the metadata list or a single record containing the complete data payload.

---

## 5.11 SF7 Advisory Report

**Page:** `pages/SF7Report.tsx`

SF7 presents a digital advisory report for a section.

Features:

- Section selection
- Adviser lookup
- Enrolled student list
- Male and female totals
- Grade-level and section information
- Print-ready SF7 advisory layout
- School branding from system settings
- Section-specific report content

This module is tied closely to the section adviser and enrolled student relationships.

---

## 5.12 Master Class List

**Page:** `pages/MasterClassListPage.tsx`

The Master Class List is a consolidated report of sections and their rosters.

Features:

- Section roster summary
- Grade-level filtering
- Search by section, adviser, or room
- Adviser name and position
- AM/PM shift
- Room
- Male, female, and total student counts
- Capacity and occupancy percentage
- Open a section profile preview
- Print
- Export the list to CSV
- Formal government and school headers from settings

The occupancy rate is calculated from enrolled students and section capacity.

---

## 5.13 Certificate of Enrollment

**Page:** `pages/CertificateOfEnrollmentPage.tsx`

This module generates printable Certificates of Enrollment.

Features:

- Certificate generation for an individual student
- Certificate generation for an entire section
- Section and adviser lookup
- School-year filtering
- Student grade and schedule information
- Enrolled subjects
- Assigned teacher for each subject
- Room information
- Print support
- School address, email, phone, logos, principal, registrar, and school name settings

Certificate subject information is derived from the selected student's section schedule. It is not stored as a separate certificate entity.

---

## 5.14 Data Import

**Page:** `pages/ImportPage.tsx`

The import module supports `.csv`, `.xls`, and `.xlsx` files.

Supported processing categories include:

- Student records
- SF5 reports
- Teacher records
- Teaching-load records
- Schedule matrices
- Section/adviser data

### Import capabilities

- CSV parsing with Papa Parse
- Excel parsing with XLSX
- Complex-header discovery
- Schedule-matrix detection
- SF5 table detection
- Grade-level normalization
- Student promotion-grade calculation
- Schedule finalization
- Import progress and log messages
- Import success and error reporting

The module contains parsing logic for different spreadsheet layouts rather than relying on a single fixed template.

---

## 5.15 System Settings

**Page:** `pages/SystemSettingsPage.tsx`  
**API:** `api/settings.php`

Settings are stored in the database as key/value records.

### General settings

- System name
- Short name
- Tagline
- Version
- Available school years
- Current school year
- Copyright text

### Header and branding settings

- Government name
- Department name
- Region
- Division
- SF7 title
- System logos and favicon

### Certificate settings

- Certificate school name
- School address
- Email
- Phone
- School-year display
- School logo
- Municipality logo
- Principal name
- Registrar name

### Other settings

- SF5 summary overrides
- Report header overrides
- Header/section/grade values stored for report contexts

Logo uploads are limited to 5 MB and allow JPEG, PNG, GIF, and WebP formats. Uploaded files are stored in `uploads/logos/`.

---

## 6. Database Schema

The main database dump is `school_management.sql`. The current database name in `api/db.php` is `school_management`.

## 6.1 `users`

Stores login users.

Main fields:

- `id`
- `username`
- `password`
- `role`
- `created_at`

Roles:

- ADMIN
- ADVISER
- PRINCIPAL

---

## 6.2 `teachers`

Stores faculty and personnel records.

Main fields include employee information, appointment status, adviser eligibility, specialization, degree fields, learning areas, teaching availability, and biographical information.

Important JSON-like columns:

- `specialization`
- `availability`

---

## 6.3 `sections`

Stores grade-level sections.

Main fields:

- `id`
- `name`
- `gradeLevel`
- `schoolYear`
- `adviserId`
- `room`
- `shift`
- `capacity`
- `status`
- timestamps

---

## 6.4 `students`

Stores learner records.

Main fields:

- Identity and name
- LRN
- Gender
- Grade level
- School year
- Section
- Previous section
- Enrollment date
- Promotion fields
- Kindergarten fields
- Enrollment status
- Import batch
- timestamps

Indexes include:

- Primary key on `id`
- Unique key on LRN plus school year
- Section lookup key

---

## 6.5 `schedules`

Stores schedule entries.

Main fields:

- `id`
- `sectionId`
- `subject`
- `teacherId`
- `schoolYear`
- `startTime`
- `endTime`
- `days`
- timestamps

`days` is stored as JSON text and decoded by the schedule API.

---

## 6.6 `sf5_imports`

Stores archived raw SF5 imports.

Main fields:

- `id`
- `filename`
- `gradeLevel`
- `section`
- `schoolYear`
- `data`
- `importDate`

The `data` column is `LONGTEXT` and contains a serialized JSON table.

---

## 6.7 `settings`

Stores configuration by key.

Main fields:

- `id`
- `setting_key`
- `setting_value`
- `description`
- timestamps

`setting_key` is unique.

---

## 6.8 `subjects`

The schema also contains a subjects table. However, the frontend subject catalog is primarily defined in `types.ts` using DepEd/K-12 subject lists. The subjects table may be a supporting or legacy data structure rather than the only source of curriculum subjects.

---

## 7. API Reference

### `GET /api/teachers.php`

Returns all teachers.

### `POST /api/teachers.php`

Creates a teacher.

### `PUT /api/teachers.php`

Updates a teacher.

### `DELETE /api/teachers.php?id=<id>`

Deletes a teacher.

---

### `GET /api/students.php?schoolYear=<year>`

Returns students for a school year.

### `POST /api/students.php`

Creates one student or a batch of students. Uses insert/update behavior.

### `PUT /api/students.php`

Updates student records.

### `DELETE /api/students.php?id=<id>`

Deletes a student.

---

### `GET /api/sections.php?schoolYear=<year>`

Returns sections for a school year.

### `POST /api/sections.php`

Creates a section.

### `PUT /api/sections.php`

Updates a section.

### `DELETE /api/sections.php?id=<id>`

Deletes a section.

---

### `GET /api/schedules.php?schoolYear=<year>`

Returns schedule entries for a school year.

### `POST /api/schedules.php`

Creates one or multiple schedule records.

### `PUT /api/schedules.php`

Updates or upserts one or multiple schedule records.

### `DELETE /api/schedules.php?id=<id>`

Deletes a schedule by ID.

### `DELETE /api/schedules.php?sectionId=<id>`

Deletes schedules for a section.

---

### `POST /api/generate_schedule.php`

Calls Gemini and returns generated schedule JSON.

### `DELETE /api/delete_duplicates.php`

Detects duplicate sections and removes duplicate section records after clearing their student assignments.

---

### `GET /api/settings.php`

Returns all settings or one setting by `key`.

### `POST /api/settings.php`

Saves a JSON setting or uploads a logo through multipart form data.

### `PUT /api/settings.php`

Updates a setting by ID.

### `DELETE /api/settings.php?id=<id>`

Deletes a setting.

---

### `GET /api/sf5_imports.php`

Returns SF5 imports, optionally by school year or ID.

### `POST /api/sf5_imports.php`

Creates one or multiple SF5 repository records.

### `PUT /api/sf5_imports.php`

Updates an SF5 repository record.

### `DELETE /api/sf5_imports.php?id=<id>`

Deletes an SF5 repository record.

---

### `POST /api/auth.php`

Attempts database username/password authentication and returns a random token. This endpoint is separate from the frontend login behavior.

---

## 8. School-Year and Multi-Year Behavior

The school year is a primary filter throughout the application.

The App:

- Loads `current_school_year` from settings
- Displays the selected year in the header
- Loads available school years from `system_available_years`
- Saves a changed current year back to settings
- Passes it to dashboards, enrollment, sections, schedules, SF5, SF7, import, and certificates

Migrations and scripts indicate support for:

- 2024-2025
- 2025-2026
- 2026-2027
- 2027-2028
- 2028-2029

SF5 promotion workflows can derive a next school year and move records into drafts.

---

## 9. Data Import and Migration Tools

The workspace includes several database setup, migration, inspection, and generation scripts:

- `setup_tables.php`
- `update_db.php`
- `migrate_sf5.php`
- `migrate_multiyear.php`
- `migrate_to_universal_ai_scheduler.ts`
- `insert_sections_2025.php`
- `init_certificate_settings.php`
- `check_schema.php`
- `check_teachers.php`
- `check_2025_students.php`
- `count_sections.php`
- `count_students.php`
- `delete_duplicates.php`
- `debug_db.php`
- `gen_data.py`
- `gen_data_v2.py`
- `gen_bulk_data.py`

There are also large SQL dump files:

- `database.sql`
- `school_management.sql`
- `school_management (4).sql`
- `bulk_generated_records.sql`
- `generated_records.sql`

These files indicate the system has been deployed and populated with sample or real import data, then updated through incremental migrations.

---

## 10. Supporting Reference and Source Files

The workspace contains DepEd and school-specific PDFs and CSV files, including:

- SF5 records
- Teaching-load records
- AM and PM schedule matrices
- DepEd order documentation
- School Form 7 and enrollment management references

The `scratch/` directory contains extraction and migration helpers. The `uploads/logos/` directory contains school and government logos used by report and certificate settings.

These files appear to be working/reference data and may contain personal or sensitive learner and personnel information. They should be excluded or protected appropriately before public distribution.

---

## 11. Setup and Run Instructions

1. Install Node.js.
2. Install PHP and MySQL/MariaDB.
3. Place the project in the XAMPP web directory.
4. Create or import the `school_management` database.
5. Configure `api/db.php` if database credentials differ.
6. Run `npm install`.
7. Start MySQL and Apache.
8. Create `.env.local` outside the web document root with `GEMINI_API_KEY=<your key>` (for the default XAMPP setup, use `C:\xampp\.env.local`).
9. Run `npm run dev`.
10. Open the Vite development server, generally on port 3000.

The Vite configuration proxies API requests to `http://localhost/School%20Enrollment%20system%20scheduler`.

---

## 12. Current Strengths

- Broad module coverage across enrollment, schedules, SF5, SF7, certificates, and administration
- School-year-aware records
- Practical spreadsheet imports
- Print and export support
- Database-backed settings
- Centralized API wrapper in `db.ts`
- Responsive sidebar and mobile navigation
- AI-assisted schedule generation
- Separate repository for raw SF5 imports
- Separation of frontend and PHP API
- Support for AM and PM shifts
- Master and section-level reporting

---

## 13. Current Limitations and Risks

### Authentication

- Frontend login is hard-coded.
- `api/auth.php` is not used.
- No API route validates a session or token.
- Role permissions are not enforced.
- Login state is stored only in browser `localStorage`.

### Data consistency

- Some IDs use database IDs while others use temporary/imported ID formats.
- Schema versions and SQL dumps appear to include overlapping migrations.
- Some school-age enum lists differ between frontend and database.
- Multiple SQL files may not represent the exact final deployed schema.

### API behavior

- `db.ts` contains several silent fallback arrays or logs for read failures.
- Some save methods swallow errors or log only to the console.
- `settings.php` is more complete than the rest of the authentication and authorization layer.
- API CORS headers are permissive (`*`) and should be restricted in deployment.

### Scheduling

- Gemini scheduling is external and probabilistic.
- The backend has no independent deterministic validation of conflicts.
- Prompt rules cannot guarantee a valid final timetable.
- Schedule assignments should be reviewed and validated before official release.

### Report and schema alignment

- The current frontend supports Kindergarten through Grade 12.
- A dumped section enumerates only Kindergarten through Grade 9 and may need migration for higher levels.
- The live database should be inspected before assuming dump files describe the exact deployed schema.

### Security

- Database credentials are stored directly in `api/db.php`.
- Production credentials should use protected environment configuration.
- Uploaded file handling should restrict existing and new filenames.
- Sensitive CSV/PDF/database files should not be committed to public repositories.
- Gemini API credentials must remain outside source control.

---

## 14. Recommended Verification Before Deployment

1. Import and verify the schema against a fresh database.
2. Verify that Grade 10–12 sections and students are valid in the live database.
3. Replace hard-coded frontend login with server-side authentication.
4. Protect every API endpoint with authenticated session or token checks.
5. Enforce ADMIN, ADVISER, and PRINCIPAL permissions.
6. Remove or restrict permissive CORS headers.
7. Add server-side schedule validation.
8. Add database transaction and foreign-key consistency checks.
9. Back up and migrate existing data before changing schema.
10. Remove credentials and personal data from public exports and source control.
11. Perform end-to-end tests for imports, enrollment promotion, duplicate handling, schedule conflicts, and report exports.
12. Confirm that all deployed settings keys exist and that no stale SQL dump is used.

---

## 15. Conclusion

This project is a complete school operations prototype with substantial functionality for enrollment, section and teacher management, DepEd-oriented reporting, spreadsheet imports, schedule creation, and formal document printing/export.

The strongest implemented areas are:

- Enrollment and section management
- SF5 promotion workflows
- SF5 repository storage
- Schedule management and AI-assisted generation
- SF7, Master Class List, and certificate reporting
- Configurable branding and school-year settings

The areas requiring the highest priority before production use are:

- Real server-side authentication
- API authorization
- Final database schema verification
- Independent schedule validation
- Security hardening
- Testing and migration control

