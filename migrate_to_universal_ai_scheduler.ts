import mysql from 'mysql2/promise';
import fs from 'fs';

// One-time migration script to populate `universal_ai_scheduler` schema
// from the current `school_management` schema.
//
// Usage (Node >= 18):
//   1) npm i -D mysql2 dotenv
//   2) Create .env.local in repo root with:
//      MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD
//      MYSQL_DB (current app DB, default school_management)
//      UNIVERSAL_MYSQL_DB (default universal_ai_scheduler)
//
// Note:
// - This script is intentionally conservative and may require adjustment for your exact timeslot mapping.
// - It is idempotent where possible (it deletes + reinserts schedule entries).

const MYSQL_HOST = process.env.MYSQL_HOST || 'localhost';
const MYSQL_PORT = Number(process.env.MYSQL_PORT || 3306);
const MYSQL_USER = process.env.MYSQL_USER || 'root';
const MYSQL_PASSWORD = process.env.MYSQL_PASSWORD || '';
const SCHOOL_DB = process.env.MYSQL_DB || 'school_management';
const UNIVERSAL_DB = process.env.UNIVERSAL_MYSQL_DB || 'universal_ai_scheduler';

const scheduleDayMap: Record<string, 'Monday'|'Tuesday'|'Wednesday'|'Thursday'|'Friday'> = {
  M: 'Monday',
  T: 'Tuesday',
  W: 'Wednesday',
  Th: 'Thursday',
  F: 'Friday',
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday'
};

// Must match universal-ai-teacher-scheduler/server.ts TIMESLOTS
const UNIVERSAL_TIMESLOTS = [
  '07:00 AM - 08:00 AM',
  '08:00 AM - 09:00 AM',
  '09:20 AM - 10:20 AM',
  '10:20 AM - 11:20 AM',
  '12:00 PM - 01:00 PM',
  '01:00 PM - 02:00 PM',
  '02:00 PM - 03:00 PM',
  '03:00 PM - 04:00 PM'
];

function formatTimeHHMMSSToUniversalSlot(timeStr: string): string | null {
  // timeStr is expected HH:MM:SS
  if (!timeStr) return null;
  const m = timeStr.match(/^(\d{2}):(\d{2}):(\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);

  // Map by start time only; this uses the universal fixed slot starts.
  // Convert HH:mm to the universal slot start.
  const slotStartToTime = new Map<string, string>([
    ['07:00 AM - 08:00 AM', '07:00 AM'],
    ['08:00 AM - 09:00 AM', '08:00 AM'],
    ['09:20 AM - 10:20 AM', '09:20 AM'],
    ['10:20 AM - 11:20 AM', '10:20 AM'],
    ['12:00 PM - 01:00 PM', '12:00 PM'],
    ['01:00 PM - 02:00 PM', '01:00 PM'],
    ['02:00 PM - 03:00 PM', '02:00 PM'],
    ['03:00 PM - 04:00 PM', '03:00 PM']
  ]);

  // Build target in HH:MM AM/PM for matching
  const to12h = (h24: number) => {
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    let h = h24 % 12;
    if (h === 0) h = 12;
    return `${String(h).padStart(2, '0')}:`;
  };

  // Create HH:MM AM/PM string similar to slot start labels
  const hour12 = ((hh + 11) % 12) + 1; // 1..12
  const ampm = hh >= 12 ? 'PM' : 'AM';
  const startLabel = `${String(hour12).padStart(2, '0')}:${String(mm).padStart(2, '0')} ${ampm}`;

  for (const slot of UNIVERSAL_TIMESLOTS) {
    const slotStartLabel = slot.split(' - ')[0];
    if (slotStartLabel === startLabel) return slot;
  }
  return null;
}

async function main() {
  const pool = mysql.createPool({
    host: MYSQL_HOST,
    port: MYSQL_PORT,
    user: MYSQL_USER,
    password: MYSQL_PASSWORD,
    connectionLimit: 10,
    multipleStatements: false
  });

  // Ensure universal DB exists
  await pool.query(`CREATE DATABASE IF NOT EXISTS \`${UNIVERSAL_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);

  // Helpers
  const q = (db: string) => `\`${db}\``;

  // grade_levels
  await pool.query(`USE ${q(UNIVERSAL_DB)};`);

  // Upsert grade levels derived from current subjects gradeLevel values.
  const [distinctGrades] = await pool.query(
    `SELECT DISTINCT gradeLevel as grade_level FROM ${q(SCHOOL_DB)}.subjects WHERE gradeLevel IS NOT NULL`
  );

  for (const row of distinctGrades as any[]) {
    const gradeName = row.grade_level;
    if (!gradeName) continue;
    await pool.query(
      `INSERT INTO grade_levels (id, name)
       VALUES (UUID_SHORT(), ?)`,
      [gradeName]
    ).catch(async () => {
      // If UUID_SHORT not supported, ignore and just insert by name.
    });
  }

  // Fallback: if grade_levels inserts failed due to UUID_SHORT, we will just rebuild.
  // Rebuild grade_levels in a deterministic way.
  await pool.query(`DELETE FROM ${q(UNIVERSAL_DB)}.grade_levels`);
  const gradeLevelsInsert: any[] = [];
  for (const row of distinctGrades as any[]) {
    const gradeName = String(row.grade_level);
    if (!gradeName) continue;
    const id = `gl-${gradeLevelsInsert.length + 1}`;
    gradeLevelsInsert.push({ id, gradeName });
  }
  for (const g of gradeLevelsInsert) {
    await pool.query(
      `INSERT INTO grade_levels (id, name) VALUES (?, ?)`,
      [g.id, g.gradeName]
    );
  }

  // Teachers migration
  await pool.query(
    `DELETE FROM ${q(UNIVERSAL_DB)}.teachers`
  );

  const [teachersRows] = await pool.query(
    `SELECT id, employeeId, name, gender, position, status, specialization, degree, yearsInService, availability FROM ${q(SCHOOL_DB)}.teachers`
  );

  for (const t of teachersRows as any[]) {
    const employee_id = String(t.employeeId);
    const full_name = String(t.name);

    // current specialization is JSON longtext; universal expects JSON array.
    let specializationArr: string[] = [];
    try {
      const parsed = typeof t.specialization === 'string' ? JSON.parse(t.specialization) : t.specialization;
      if (Array.isArray(parsed)) specializationArr = parsed.map(String);
      else specializationArr = [];
    } catch {
      specializationArr = [];
    }

    // Universal requires department + specialization
    // We set department to empty-derived from first specialization entry or a fallback.
    const department = (specializationArr[0] || 'General').toString();

    // preferred_days JSON array
    const preferred_days = JSON.stringify(['Monday','Tuesday','Wednesday','Thursday','Friday']);
    const preferred_time_start = '07:00 AM';
    const preferred_time_end = '05:00 PM';

    const min_hours = 0;
    const max_hours = 40;

    await pool.query(
      `INSERT INTO ${q(UNIVERSAL_DB)}.teachers (
        employee_id, no, first_name, middle_name, last_name, full_name, gender,
        fund_source, position, nature_of_appointment, degree_finished, baccalaureate,
        major_specialization, minor, post_graduate_degree, learning_areas_taught, others,
        non_advisers, date_of_permanent_appointment, date_of_birth,
        department, specialization, min_hours, max_hours, preferred_days, preferred_time_start, preferred_time_end, employment_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE full_name=VALUES(full_name)`,
      [
        employee_id,
        null,
        null,
        null,
        null,
        full_name,
        t.gender ? String(t.gender).replace(/^(Male|Female)$/,'$1') : null,
        null,
        String(t.position || ''),
        null,
        String(t.degree || ''),
        null,
        null,
        null,
        null,
        null,
        null,
        Number(t.isAdviserEligible || 0),
        null,
        null,
        department,
        JSON.stringify(specializationArr),
        min_hours,
        max_hours,
        preferred_days,
        preferred_time_start,
        preferred_time_end,
        'Full-Time'
      ]
    );
  }

  // Subjects migration
  await pool.query(`DELETE FROM ${q(UNIVERSAL_DB)}.subjects`);
  const [subjectsRows] = await pool.query(
    `SELECT id, code, name, gradeLevel, description FROM ${q(SCHOOL_DB)}.subjects WHERE isActive=1`
  );

  for (const s of subjectsRows as any[]) {
    // universal expects weekly_hours, required_meetings, dept, term_assignment
    const weekly_hours = 4;
    const required_meetings = 4;

    // dept: best-effort using code prefix
    // e.g. FIL->Filipino, MATH->Mathematics, EPP->EPP/TLE, TLE->EPP/TLE
    const code = String(s.code);
    let dept = 'General';
    if (code.startsWith('FIL')) dept = 'Filipino';
    else if (code.startsWith('MATH')) dept = 'Mathematics';
    else if (code.startsWith('SCI')) dept = 'Science';
    else if (code.startsWith('ESP')) dept = 'Edukasyon sa Pagpapakatao (EsP)';
    else if (code.startsWith('AP')) dept = 'Araling Panlipunan';
    else if (code.startsWith('EPP') || code.startsWith('TLE') || code.startsWith('TLE')) dept = 'EPP/TLE';
    else if (code.startsWith('ENG')) dept = 'English';
    else dept = String(s.description || 'General');

    await pool.query(
      `INSERT INTO ${q(UNIVERSAL_DB)}.subjects (
        code, name, grade_level, weekly_hours, required_meetings, dept, term_assignment
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE name=VALUES(name)`
      ,
      [String(s.code), String(s.name), String(s.gradeLevel), weekly_hours, required_meetings, dept, 'All Terms']
    );
  }

  // Sections migration
  await pool.query(`DELETE FROM ${q(UNIVERSAL_DB)}.sections`);

  const [sectionsRows] = await pool.query(
    `SELECT id, name, gradeLevel, track, adviserId, capacity FROM ${q(SCHOOL_DB)}.sections`
  );

  for (const sec of sectionsRows as any[]) {
    // universal track expects ENUM values.
    const trackRaw = sec.track || 'General';
    const track = ['General','STEM','ABM','HUMSS','GAS','TVL'].includes(trackRaw) ? trackRaw : 'General';

    // universal adviser_teacher_id points to teachers.id (AUTO_INCREMENT),
    // so we need to map based on current adviserId => universal teacher.employee_id or employeeId.
    // In current schema adviserId is teachers.id (varchar) not employeeId.
    // We will map by employeeId if possible.

    let adviser_teacher_id: number | null = null;
    if (sec.adviserId) {
      const adviserId = String(sec.adviserId);
      // find universal teacher by employee_id = school teachers.employeeId where school teachers.id matches adviserId
      const [adviserEmp] = await pool.query(
        `SELECT employeeId FROM ${q(SCHOOL_DB)}.teachers WHERE id=? LIMIT 1`,
        [adviserId]
      );
      const emp = (adviserEmp as any[])[0]?.employeeId;
      if (emp) {
        const [uT] = await pool.query(
          `SELECT id FROM ${q(UNIVERSAL_DB)}.teachers WHERE employee_id=? LIMIT 1`,
          [String(emp)]
        );
        adviser_teacher_id = (uT as any[])[0]?.id ?? null;
      }
    }

    const student_count = Number(sec.capacity || 30);

    await pool.query(
      `INSERT INTO ${q(UNIVERSAL_DB)}.sections (name, grade_level, student_count, track, adviser_teacher_id)
       VALUES (?, ?, ?, ?, ?)`,
      [String(sec.name), String(sec.gradeLevel), student_count, track, adviser_teacher_id]
    );
  }

  // Rooms migration
  await pool.query(`DELETE FROM ${q(UNIVERSAL_DB)}.rooms`);

  // derive rooms from distinct section.room values if exists; otherwise create default classroom rooms.
  const [roomValues] = await pool.query(
    `SELECT DISTINCT room FROM ${q(SCHOOL_DB)}.sections WHERE room IS NOT NULL AND room <> ''`
  );

  const defaultRooms = ['Room 1','Room 2','Room 3'];
  const values = (roomValues as any[]).map(r => String(r.room));
  const roomsToInsert = values.length ? values : defaultRooms;

  let idx = 0;
  for (const r of roomsToInsert) {
    idx++;
    let room_type: any = 'Classroom';
    if (/science/i.test(r)) room_type = 'Science Lab';
    else if (/computer/i.test(r)) room_type = 'Computer Lab';
    else if (/gym/i.test(r)) room_type = 'Gymnasium';
    else if (/library/i.test(r)) room_type = 'Library';

    const capacity = 60;
    await pool.query(
      `INSERT INTO ${q(UNIVERSAL_DB)}.rooms (name, room_type, capacity)
       VALUES (?, ?, ?)`,
      [r, room_type, capacity]
    );
  }

  // Schedule terms
  await pool.query(`DELETE FROM ${q(UNIVERSAL_DB)}.schedule_terms`);
  await pool.query(
    `INSERT INTO ${q(UNIVERSAL_DB)}.schedule_terms (term, status, generated_by)
     VALUES ('Term 1','Published','migration'), ('Term 2','Published','migration'), ('Term 3','Published','migration')`
  );

  // schedule_entries migration (Term 1 only since old data doesn’t store term)
  // We will clear existing schedule_entries, then insert Term 1 based on current schedules table.
  await pool.query(`DELETE FROM ${q(UNIVERSAL_DB)}.schedule_entries`);

  // Load mappings for IDs by matching labels.
  // - schedule.sectionId maps to universal sections.name
  // - schedule.teacherId maps to universal teachers.employee_id from school teachers.id
  // - schedule.subject maps to universal subjects.name
  const [schedulesRows] = await pool.query(
    `SELECT id, sectionId, subject, teacherId, startTime, endTime, days FROM ${q(SCHOOL_DB)}.schedules`
  );

  for (const sch of schedulesRows as any[]) {
    const sectionId = String(sch.sectionId);
    const subjectName = String(sch.subject);
    const teacherRowId = String(sch.teacherId);

    // universal IDs
    const [uSection] = await pool.query(
      `SELECT id FROM ${q(UNIVERSAL_DB)}.sections WHERE name=? LIMIT 1`,
      [sectionId]
    );
    const uSectionId = (uSection as any[])[0]?.id;

    // school sectionId in your data is universal sectionId already like 's697...'
    // Our universal sections inserted using name, not id. This mapping may not work if names differ.
    // We'll attempt fallback by matching grade+student_count name.
    if (!uSectionId) {
      const [uSection2] = await pool.query(
        `SELECT id FROM ${q(UNIVERSAL_DB)}.sections ORDER BY id DESC LIMIT 1`
      );
      const fallback = (uSection2 as any[])[0]?.id;
      if (!fallback) continue;
    }

    // universal teacher mapping
    // school teacher id -> employeeId -> universal teacher.id
    const [teacherEmpRows] = await pool.query(
      `SELECT employeeId FROM ${q(SCHOOL_DB)}.teachers WHERE id=? LIMIT 1`,
      [teacherRowId]
    );
    const emp = (teacherEmpRows as any[])[0]?.employeeId;
    if (!emp) continue;

    const [uTeacherRows] = await pool.query(
      `SELECT id FROM ${q(UNIVERSAL_DB)}.teachers WHERE employee_id=? LIMIT 1`,
      [String(emp)]
    );
    const uTeacherId = (uTeacherRows as any[])[0]?.id;
    if (!uTeacherId) continue;

    // subject mapping by name
    const [uSubRows] = await pool.query(
      `SELECT id FROM ${q(UNIVERSAL_DB)}.subjects WHERE name=? LIMIT 1`,
      [subjectName]
    );
    const uSubjectId = (uSubRows as any[])[0]?.id;
    if (!uSubjectId) continue;

    // room selection: universal uses rooms table; we do best-effort: choose any room.
    const [uRoomRows] = await pool.query(
      `SELECT id FROM ${q(UNIVERSAL_DB)}.rooms ORDER BY id ASC LIMIT 1`
    );
    const uRoomId = (uRoomRows as any[])[0]?.id;
    if (!uRoomId) continue;

    // days decode
    let daysArr: string[] = [];
    try {
      daysArr = typeof sch.days === 'string' ? JSON.parse(sch.days) : sch.days;
    } catch {
      daysArr = [];
    }

    const slot = formatTimeHHMMSSToUniversalSlot(String(sch.startTime));
    if (!slot) {
      // skip unknown start times
      continue;
    }

    const scheduleTermId = (await pool.query(
      `SELECT id FROM ${q(UNIVERSAL_DB)}.schedule_terms WHERE term='Term 1' LIMIT 1`
    ))[0];

    const scheduleTermRowId = (scheduleTermId as any[])[0]?.id;
    if (!scheduleTermRowId) continue;

    for (const d of daysArr) {
      const mappedDay = scheduleDayMap[String(d)] || null;
      if (!mappedDay) continue;

      await pool.query(
        `INSERT INTO ${q(UNIVERSAL_DB)}.schedule_entries (
          schedule_term_id, term, teacher_id, subject_id, section_id, room_id, day, time_slot
        ) VALUES (?, 'Term 1', ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE teacher_id=VALUES(teacher_id)`
        ,
        [scheduleTermRowId, uTeacherId, uSubjectId, uSectionId, uRoomId, mappedDay, slot]
      );
    }
  }

  console.log('Migration completed.');
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

