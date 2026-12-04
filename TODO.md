# TODO — Universal AI Teacher Scheduler integration (Option B)

## Step 1 — Gather & confirm targets (done)
- Universal backend + UI found under `universal-ai-teacher-scheduler/`.
- Current app uses different schedule schema (`school_management` tables: schedules/teachers/sections/subjects).
- Universal requires `universal_ai_scheduler` schema + `schedule_entries`.

## Step 2 — Create one-time migration script
- Create script under repo (new file) to:
  - Ensure DB `universal_ai_scheduler` exists.
  - Insert/migrate master data:
    - grade_levels
    - teachers (employee_id, full_name, department/specialization, min/max hours, preferred_days, preferred_time_start/end)
    - subjects (code/name/grade_level/weekly_hours/required_meetings/dept/term_assignment)
    - sections (name/grade_level/student_count/track/adviser_teacher_id)
    - rooms (derive from `sections.room` and/or create defaults)
  - Migrate existing schedule rows:
    - Split `schedules.days` JSON into universal `day`
    - Convert `startTime/endTime` to universal `time_slot` (needs mapping based on universal TIMESLOTS)
    - Create `schedule_entries` rows with correct teacher_id/subject_id/section_id/room_id.
  - Backfill `schedule_terms` for Term 1/2/3.
- Output: idempotent migration (safe to re-run).

## Step 3 — Wire PHP endpoints to universal backend
- Update/disable old PHP scheduler endpoints:
  - `api/schedules.php`
  - `api/generate_schedule.php`
- Implement proxy endpoints (or rewrite existing ones) so calls map to universal:
  - GET `/api/data`
  - POST `/api/generate`
  - PUT/DELETE `/api/schedules/:id`
  - POST `/api/reset`
  - POST `/api/active-term`
  - and any additional master-data endpoints required by the UI.

## Step 4 — Point timetable UI to universal SPA
- Optionally embed universal SPA under your existing app routes.
- Ensure CORS/base URLs and `/api/*` calls hit universal backend.

## Step 5 — Verify
- Run migration script.
- Start universal server, verify `/api/data` and `/api/generate` work.
- Confirm timetable page updates schedules using universal endpoints.

