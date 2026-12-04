# Phase 3: Academic Management

Phase 3 adds configurable academic-year curricula, a K–10 subject catalog, curriculum subject memberships, teacher-to-section assignments, and a school-room catalog. Existing schedules retain their original subject text; a nullable subject link is populated only when the legacy data can be matched safely.

The academic management page supports curriculum versions, subjects, teaching assignments, and rooms. Schedule generation now uses the selected school year's active curriculum (or its available curriculum when none is active), and schedule saves reject overlapping teacher, section, or named-room bookings.

## Migration

The migration was executed against the configured MySQL database and rerun successfully to check idempotence. It creates/seeds the academic tables and links existing data where possible. At execution, 32 legacy schedules remained without a catalog subject link because three sections had no grade level; those records were left unchanged rather than assigned an assumed grade. Existing section rooms were all `TBD`, so no rooms could be inferred.

To run it manually from the project root:

```powershell
C:\xampp\php\php.exe migrate_phase3_academics.php
```

Back up the database before running migrations in another environment. The pre-migration snapshot from this execution is `phase3_pre_migration_backup.sql`.

## Verification

- PHP syntax checks passed for `api/academic.php`, `api/schedules.php`, and `migrate_phase3_academics.php`.
- `npm run build` passed.
- `git diff --check` passed.
- Authenticated end-to-end CRUD and schedule-conflict workflows were not verified.

The build reports Vite's existing large-bundle warning; it does not fail the build.
