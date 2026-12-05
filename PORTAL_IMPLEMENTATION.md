# Student and Teacher Portals

## Implemented

- Added `STUDENT` and `TEACHER` login roles.
- Added `linkedEntityType` and `linkedEntityId` to `users` so portal accounts are tied to exact student or teacher records.
- Added role-aware portal dashboards.
- Added an admin portal-account management page.
- Added separate account creation for linked student and teacher records.

## Student Portal

The student portal displays:

- Linked student profile and section
- School schedule
- Quarter grades
- Monthly attendance
- Enrollment history

Data is restricted to the student record linked by the authenticated account.

## Teacher Portal

The teacher portal displays:

- Teacher profile
- Class schedule
- Teaching assignments
- Advisory sections

Data is restricted to the teacher record linked by the authenticated account.

## Admin Account Management

Administrators can create student or teacher accounts, assign them to an existing student or teacher record, and view account status and last login.

Passwords must contain at least 12 characters.

## Migration

Before migration:

```text
portal_pre_migration_backup_20261205_134333.sql
```

Run manually in another environment:

```powershell
C:\xampp\php\php.exe migrate_portal_accounts.php
```

The migration was rerun successfully for idempotence.

## Verification

- PHP syntax checks passed for authentication, portal API, and migration files.
- `npm run build` passed.
- `git diff --check` passed.
- Live portal accounts still require account creation and end-to-end login testing.
