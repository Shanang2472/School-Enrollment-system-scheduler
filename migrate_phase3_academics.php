<?php
require_once 'api/db.php';

function phase3ColumnExists($pdo, $table, $column) {
    $stmt = $pdo->prepare(
        "SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?"
    );
    $stmt->execute([$table, $column]);
    return (int)$stmt->fetchColumn() > 0;
}

function phase3AddColumn($pdo, $table, $column, $definition) {
    if (!phase3ColumnExists($pdo, $table, $column)) {
        $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
    }
}

try {
    $pdo->exec("ALTER TABLE subjects MODIFY gradeLevel VARCHAR(50) NOT NULL");
    phase3AddColumn($pdo, 'subjects', 'learningArea', 'VARCHAR(100) NULL AFTER code');
    phase3AddColumn($pdo, 'subjects', 'updated_at', 'TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP');
    phase3AddColumn($pdo, 'schedules', 'subjectId', 'VARCHAR(50) NULL AFTER subject');

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS curricula (
            id VARCHAR(50) NOT NULL PRIMARY KEY,
            name VARCHAR(150) NOT NULL,
            schoolYear VARCHAR(20) NOT NULL,
            version VARCHAR(30) NOT NULL DEFAULT '1',
            status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
            createdBy VARCHAR(50) NULL,
            createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY unique_curriculum_year_version (schoolYear, version),
            INDEX idx_curricula_status (status)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS curriculum_subjects (
            id VARCHAR(50) NOT NULL PRIMARY KEY,
            curriculumId VARCHAR(50) NOT NULL,
            subjectId VARCHAR(50) NOT NULL,
            gradeLevel VARCHAR(50) NOT NULL,
            weeklyHours DECIMAL(5,2) NULL,
            isRequired TINYINT(1) NOT NULL DEFAULT 1,
            sortOrder INT UNSIGNED NOT NULL DEFAULT 0,
            UNIQUE KEY unique_curriculum_grade_subject (curriculumId, gradeLevel, subjectId),
            INDEX idx_curriculum_subject_grade (gradeLevel),
            INDEX idx_curriculum_subject_subject (subjectId)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS teaching_assignments (
            id VARCHAR(50) NOT NULL PRIMARY KEY,
            teacherId VARCHAR(50) NOT NULL,
            subjectId VARCHAR(50) NOT NULL,
            sectionId VARCHAR(50) NOT NULL,
            schoolYear VARCHAR(20) NOT NULL,
            weeklyHours DECIMAL(5,2) NOT NULL DEFAULT 0,
            isActive TINYINT(1) NOT NULL DEFAULT 1,
            createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY unique_section_subject_year (sectionId, subjectId, schoolYear),
            INDEX idx_teaching_assignments_teacher (teacherId, schoolYear),
            INDEX idx_teaching_assignments_section (sectionId, schoolYear)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS school_rooms (
            id VARCHAR(50) NOT NULL PRIMARY KEY,
            name VARCHAR(100) NOT NULL,
            building VARCHAR(100) NULL,
            capacity INT UNSIGNED NULL,
            isActive TINYINT(1) NOT NULL DEFAULT 1,
            UNIQUE KEY unique_room_name (name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $setting = $pdo->prepare("SELECT setting_value FROM settings WHERE setting_key = 'current_school_year' LIMIT 1");
    $setting->execute();
    $schoolYear = $setting->fetchColumn() ?: '2026-2027';
    $years = array_unique(array_filter(array_merge(
        [$schoolYear],
        $pdo->query("SELECT DISTINCT schoolYear FROM sections")->fetchAll(PDO::FETCH_COLUMN),
        $pdo->query("SELECT DISTINCT schoolYear FROM schedules")->fetchAll(PDO::FETCH_COLUMN)
    )));
    $curriculaByYear = [];
    $createCurriculum = $pdo->prepare(
        "INSERT IGNORE INTO curricula (id, name, schoolYear, version, status)
         VALUES (?, ?, ?, '1', 'ACTIVE')"
    );
    foreach ($years as $year) {
        $curriculumId = 'cur-' . substr(sha1($year . '-1'), 0, 20);
        $createCurriculum->execute([$curriculumId, "K-10 Curriculum $year", $year]);
        $findCurriculum = $pdo->prepare("SELECT id FROM curricula WHERE schoolYear = ? AND version = '1' LIMIT 1");
        $findCurriculum->execute([$year]);
        $curriculaByYear[$year] = $findCurriculum->fetchColumn();
    }

    $levels = [
        'Kindergarten', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4',
        'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10'
    ];
    $common = [
        ['Filipino', 'FIL', 'Filipino'],
        ['English', 'ENG', 'English'],
        ['Mathematics', 'MATH', 'Mathematics'],
        ['Science', 'SCI', 'Science'],
        ['Araling Panlipunan', 'AP', 'Social Studies'],
        ['Edukasyon sa Pagpapakatao (EsP)', 'ESP', 'Values Education'],
        ['Music', 'MUS', 'MAPEH'],
        ['Arts', 'ART', 'MAPEH'],
        ['Physical Education', 'PE', 'MAPEH'],
        ['Health', 'HEA', 'MAPEH'],
    ];

    $insertSubject = $pdo->prepare(
        "INSERT IGNORE INTO subjects (id, name, code, gradeLevel, learningArea, description, isActive)
         VALUES (?, ?, ?, ?, ?, ?, 1)"
    );
    $insertMembership = $pdo->prepare(
        "INSERT IGNORE INTO curriculum_subjects
         (id, curriculumId, subjectId, gradeLevel, weeklyHours, isRequired, sortOrder)
         VALUES (?, ?, ?, ?, NULL, 1, ?)"
    );

    foreach ($levels as $index => $gradeLevel) {
        $subjects = $common;
        if ($gradeLevel === 'Kindergarten') {
            $subjects = array_values(array_filter($common, function($subject) {
                return !in_array($subject[1], ['AP'], true);
            }));
        } elseif (in_array($gradeLevel, ['Grade 1', 'Grade 2', 'Grade 3'], true)) {
            $subjects[] = ['Mother Tongue', 'MT', 'Languages'];
        } elseif (in_array($gradeLevel, ['Grade 4', 'Grade 5', 'Grade 6'], true)) {
            $subjects[] = ['EPP / TLE', 'EPP', 'Technology and Livelihood Education'];
        } else {
            $subjects[] = ['Technology and Livelihood Education (TLE)', 'TLE', 'Technology and Livelihood Education'];
        }

        foreach ($subjects as $order => $subject) {
            $subjectId = 'sub-' . substr(sha1($gradeLevel . '|' . $subject[1]), 0, 24);
            $insertSubject->execute([
                $subjectId,
                $subject[0],
                $subject[1],
                $gradeLevel,
                $subject[2],
                'Editable initial curriculum entry',
            ]);
        }
    }

    $scheduledSubjects = $pdo->query(
        "SELECT DISTINCT s.subject, sec.gradeLevel
         FROM schedules s
         JOIN sections sec ON sec.id = s.sectionId
         WHERE s.subject IS NOT NULL AND s.subject <> ''"
    )->fetchAll(PDO::FETCH_ASSOC);
    foreach ($scheduledSubjects as $row) {
        $name = trim($row['subject']);
        $gradeLevel = $row['gradeLevel'];
        if (!$name || !in_array($gradeLevel, $levels, true)) {
            continue;
        }
        $code = strtoupper(preg_replace('/[^A-Z0-9]/', '', $name));
        $code = substr($code ?: 'SUB', 0, 20);
        $learningArea = $name;
        $find = $pdo->prepare("SELECT id FROM subjects WHERE gradeLevel = ? AND (LOWER(name) = LOWER(?) OR UPPER(code) = UPPER(?)) LIMIT 1");
        $find->execute([$gradeLevel, $name, $code]);
        $subjectId = $find->fetchColumn();
        if (!$subjectId) {
            $subjectId = 'sub-' . substr(sha1($gradeLevel . '|' . $name), 0, 24);
            $insertSubject->execute([
                $subjectId,
                $name,
                $code,
                $gradeLevel,
                $learningArea,
                'Preserved from existing class schedules',
            ]);
        }
    }

    $linkSchedules = $pdo->prepare(
        "UPDATE schedules s
         JOIN sections sec ON sec.id = s.sectionId
         JOIN subjects sub ON sub.gradeLevel = sec.gradeLevel
           AND (LOWER(sub.name) = LOWER(s.subject) OR UPPER(sub.code) = UPPER(s.subject))
         SET s.subjectId = sub.id
         WHERE s.subjectId IS NULL"
    );
    $linkSchedules->execute();

    $subjects = $pdo->query("SELECT id, gradeLevel FROM subjects WHERE isActive = 1")->fetchAll(PDO::FETCH_ASSOC);
    foreach ($curriculaByYear as $year => $curriculumId) {
        foreach ($subjects as $subject) {
            $subjectId = $subject['id'];
            $gradeLevel = $subject['gradeLevel'];
            $membershipId = 'cs-' . substr(sha1($curriculumId . '|' . $gradeLevel . '|' . $subjectId), 0, 24);
            $insertMembership->execute([
                $membershipId,
                $curriculumId,
                $subjectId,
                $gradeLevel,
                0,
            ]);
        }
    }

    $rooms = $pdo->query(
        "SELECT DISTINCT room FROM sections WHERE room IS NOT NULL AND TRIM(room) <> '' AND UPPER(TRIM(room)) <> 'TBD'"
    )->fetchAll(PDO::FETCH_COLUMN);
    $insertRoom = $pdo->prepare("INSERT IGNORE INTO school_rooms (id, name) VALUES (?, ?)");
    foreach ($rooms as $roomName) {
        $roomName = trim($roomName);
        if ($roomName !== '') {
            $insertRoom->execute(['room-' . substr(sha1($roomName), 0, 24), $roomName]);
        }
    }

    $scheduleAssignments = $pdo->query(
        "SELECT s.sectionId, s.teacherId, s.subjectId, s.schoolYear, s.startTime, s.endTime, s.days
         FROM schedules s
         WHERE s.teacherId IS NOT NULL AND s.subjectId IS NOT NULL"
    )->fetchAll(PDO::FETCH_ASSOC);
    $assignmentTotals = [];
    foreach ($scheduleAssignments as $entry) {
        $key = $entry['sectionId'] . '|' . $entry['teacherId'] . '|' . $entry['subjectId'] . '|' . $entry['schoolYear'];
        $start = strtotime($entry['startTime']);
        $end = strtotime($entry['endTime']);
        $days = json_decode($entry['days'] ?: '[]', true);
        $dayCount = is_array($days) && count($days) ? count(array_unique($days)) : 5;
        if ($start === false || $end === false || $end <= $start) continue;
        if (!isset($assignmentTotals[$key])) {
            $assignmentTotals[$key] = [
                'sectionId' => $entry['sectionId'],
                'teacherId' => $entry['teacherId'],
                'subjectId' => $entry['subjectId'],
                'schoolYear' => $entry['schoolYear'],
                'weeklyHours' => 0,
            ];
        }
        $assignmentTotals[$key]['weeklyHours'] += (($end - $start) / 3600) * $dayCount;
    }
    $insertAssignment = $pdo->prepare(
        "INSERT IGNORE INTO teaching_assignments
         (id, teacherId, subjectId, sectionId, schoolYear, weeklyHours, isActive)
         VALUES (?, ?, ?, ?, ?, ?, 1)"
    );
    foreach ($assignmentTotals as $assignment) {
        $assignmentId = 'asg-' . substr(sha1(implode('|', [
            $assignment['sectionId'], $assignment['subjectId'], $assignment['schoolYear'],
        ])), 0, 24);
        $insertAssignment->execute([
            $assignmentId,
            $assignment['teacherId'],
            $assignment['subjectId'],
            $assignment['sectionId'],
            $assignment['schoolYear'],
            round($assignment['weeklyHours'], 2),
        ]);
    }

    echo "Phase 3 academic management migration completed for $schoolYear.\n";
} catch (Throwable $e) {
    http_response_code(500);
    echo "Migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
