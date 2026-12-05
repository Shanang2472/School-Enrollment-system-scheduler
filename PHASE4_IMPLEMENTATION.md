# Phase 4: Attendance and Assessment

Phase 4 extends the existing SF2 attendance implementation with normalized grade and assessment records.

## Implemented

- Grade components for each section, subject, and quarter
- Student component scores and weighted quarter-grade calculation
- Quarter grade saving and remarks
- OPEN, LOCKED, and APPROVED grading-period states
- Promotion-history table for later promotion/completion workflows
- Protected Gradebook page with section, subject, and quarter selection

The existing SF2 attendance module remains the attendance workflow. It stores daily attendance codes and monthly configuration in `sf2_attendance_records` and `sf2_month_configs`.

## Migration

Before migration, the live database was backed up to:

```text
phase4_pre_migration_backup_20261205_130647.sql
```

The migration creates:

- `grade_components`
- `student_grades`
- `grade_period_locks`
- `promotion_history`

Run manually in another environment:

```powershell
C:\xampp\php\php.exe migrate_phase4_grades.php
```

The migration was executed once and rerun successfully for idempotence.

## Verification

- PHP syntax checks passed for `api/grades.php` and `migrate_phase4_grades.php`.
- `npm run build` passed.
- `git diff --check` passed.
- Authenticated gradebook CRUD and approval workflows still require end-to-end browser/API testing with live credentials.
