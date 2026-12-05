<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

require_once 'db.php';
require_once 'auth_helper.php';

$user = requireApiUser(['STUDENT', 'TEACHER']);
$schoolYear = trim((string)($_GET['schoolYear'] ?? ''));

try {
    if ($user['role'] === 'STUDENT') {
        $studentId = $user['linkedEntityId'] ?? '';
        if ($studentId === '') {
            http_response_code(403);
            echo json_encode(['error' => 'Student account is not linked to a student record']);
            exit;
        }

        $studentSql = "SELECT s.*, sec.name AS sectionName, sec.room AS sectionRoom
                       FROM students s LEFT JOIN sections sec ON sec.id = s.sectionId
                       WHERE s.id = ?";
        $studentParams = [$studentId];
        $stmt = $pdo->prepare($studentSql);
        $stmt->execute($studentParams);
        $student = $stmt->fetch();
        if (!$student) {
            http_response_code(404);
            echo json_encode(['error' => 'Linked student record not found']);
            exit;
        }

        $scheduleSql = "SELECT sc.*, t.name AS teacherName, sec.name AS sectionName
                        FROM schedules sc
                        LEFT JOIN teachers t ON t.id = sc.teacherId
                        LEFT JOIN sections sec ON sec.id = sc.sectionId
                        WHERE sc.sectionId = ?";
        $scheduleParams = [$student['sectionId']];
        if ($schoolYear !== '') {
            $scheduleSql .= " AND sc.schoolYear = ?";
            $scheduleParams[] = $schoolYear;
        }
        $scheduleSql .= " ORDER BY sc.startTime";
        $stmt = $pdo->prepare($scheduleSql);
        $stmt->execute($scheduleParams);
        $schedules = $stmt->fetchAll();

        $gradeSql = "SELECT sg.*, sub.name AS subjectName, sub.code AS subjectCode
                     FROM student_grades sg
                     JOIN subjects sub ON sub.id = sg.subjectId
                     WHERE sg.studentId = ?";
        $gradeParams = [$studentId];
        if ($schoolYear !== '') {
            $gradeSql .= " AND sg.schoolYear = ?";
            $gradeParams[] = $schoolYear;
        }
        $gradeSql .= " ORDER BY sg.quarter, sub.name";
        $stmt = $pdo->prepare($gradeSql);
        $stmt->execute($gradeParams);
        $grades = $stmt->fetchAll();
        foreach ($grades as &$grade) {
            $grade['componentScores'] = $grade['componentScores'] ? json_decode($grade['componentScores'], true) : [];
        }

        $attendanceStmt = $pdo->prepare(
            "SELECT schoolYear, monthKey, dailyCodes, remarks
             FROM sf2_attendance_records WHERE studentId = ?
             " . ($schoolYear !== '' ? "AND schoolYear = ?" : "") . "
             ORDER BY monthKey DESC"
        );
        $attendanceParams = [$studentId];
        if ($schoolYear !== '') $attendanceParams[] = $schoolYear;
        $attendanceStmt->execute($attendanceParams);
        $attendance = $attendanceStmt->fetchAll();
        foreach ($attendance as &$record) {
            $record['dailyCodes'] = $record['dailyCodes'] ? json_decode($record['dailyCodes'], true) : [];
        }

        $historyStmt = $pdo->prepare(
            "SELECT * FROM enrollment_history WHERE studentId = ? ORDER BY schoolYear DESC"
        );
        $historyStmt->execute([$studentId]);
        echo json_encode([
            'role' => 'STUDENT',
            'student' => $student,
            'schedules' => $schedules,
            'grades' => $grades,
            'attendance' => $attendance,
            'enrollmentHistory' => $historyStmt->fetchAll(),
        ]);
        exit;
    }

    $teacherId = $user['linkedEntityId'] ?? '';
    if ($teacherId === '') {
        http_response_code(403);
        echo json_encode(['error' => 'Teacher account is not linked to a teacher record']);
        exit;
    }

    $stmt = $pdo->prepare("SELECT * FROM teachers WHERE id = ?");
    $stmt->execute([$teacherId]);
    $teacher = $stmt->fetch();
    if (!$teacher) {
        http_response_code(404);
        echo json_encode(['error' => 'Linked teacher record not found']);
        exit;
    }
    $teacher['specialization'] = $teacher['specialization'] ? json_decode($teacher['specialization'], true) : [];
    $teacher['availability'] = $teacher['availability'] ? json_decode($teacher['availability'], true) : [];

    $scheduleSql = "SELECT sc.*, sec.name AS sectionName, sec.gradeLevel, sec.room
                    FROM schedules sc JOIN sections sec ON sec.id = sc.sectionId
                    WHERE sc.teacherId = ?";
    $scheduleParams = [$teacherId];
    if ($schoolYear !== '') {
        $scheduleSql .= " AND sc.schoolYear = ?";
        $scheduleParams[] = $schoolYear;
    }
    $scheduleSql .= " ORDER BY sc.startTime";
    $stmt = $pdo->prepare($scheduleSql);
    $stmt->execute($scheduleParams);
    $schedules = $stmt->fetchAll();

    $assignmentSql = "SELECT ta.*, sub.name AS subjectName, sub.code AS subjectCode,
                             sec.name AS sectionName, sec.gradeLevel, sec.room
                      FROM teaching_assignments ta
                      JOIN subjects sub ON sub.id = ta.subjectId
                      JOIN sections sec ON sec.id = ta.sectionId
                      WHERE ta.teacherId = ?";
    $assignmentParams = [$teacherId];
    if ($schoolYear !== '') {
        $assignmentSql .= " AND ta.schoolYear = ?";
        $assignmentParams[] = $schoolYear;
    }
    $assignmentSql .= " ORDER BY sec.gradeLevel, sec.name";
    $assignmentStmt = $pdo->prepare($assignmentSql);
    $assignmentStmt->execute($assignmentParams);
    $assignments = $assignmentStmt->fetchAll();

    $advisorySql = "SELECT * FROM sections WHERE adviserId = ?";
    $advisoryParams = [$teacherId];
    if ($schoolYear !== '') {
        $advisorySql .= " AND schoolYear = ?";
        $advisoryParams[] = $schoolYear;
    }
    $advisoryStmt = $pdo->prepare($advisorySql);
    $advisoryStmt->execute($advisoryParams);
    $advisorySections = $advisoryStmt->fetchAll();

    echo json_encode([
        'role' => 'TEACHER',
        'teacher' => $teacher,
        'schedules' => $schedules,
        'assignments' => $assignments,
        'advisorySections' => $advisorySections,
    ]);
    exit;
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Portal server error: ' . $e->getMessage()]);
}
