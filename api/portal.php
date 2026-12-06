<?php
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json');
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

$user = requireApiUser([
    'STUDENT', 'TEACHER', 'PARENT', 'ADVISER',
    'REGISTRAR', 'ACCOUNTING', 'LIBRARIAN', 'GUIDANCE', 'NURSE', 'HR', 'MAINTENANCE',
]);
$schoolYear = trim((string) ($_GET['schoolYear'] ?? ''));

try {

    // ── STUDENT portal ───────────────────────────────────────────────────────
    if ($user['role'] === 'STUDENT') {
        $studentId = $user['linkedEntityId'] ?? '';
        if ($studentId === '') {
            http_response_code(403);
            echo json_encode(['error' => 'Student account is not linked to a student record']);
            exit;
        }

        $stmt = $pdo->prepare(
            "SELECT s.*, sec.name AS sectionName, sec.room AS sectionRoom
             FROM students s LEFT JOIN sections sec ON sec.id = s.sectionId
             WHERE s.id = ?"
        );
        $stmt->execute([$studentId]);
        $student = $stmt->fetch();
        if (!$student) {
            http_response_code(404);
            echo json_encode(['error' => 'Linked student record not found']);
            exit;
        }

        $scheduleSql    = "SELECT sc.*, t.name AS teacherName, sec.name AS sectionName
                           FROM schedules sc
                           LEFT JOIN teachers t ON t.id = sc.teacherId
                           LEFT JOIN sections sec ON sec.id = sc.sectionId
                           WHERE sc.sectionId = ?";
        $scheduleParams = [$student['sectionId']];
        if ($schoolYear !== '') { $scheduleSql .= " AND sc.schoolYear = ?"; $scheduleParams[] = $schoolYear; }
        $scheduleSql .= " ORDER BY sc.startTime";
        $stmt = $pdo->prepare($scheduleSql);
        $stmt->execute($scheduleParams);
        $schedules = $stmt->fetchAll();

        $gradeSql    = "SELECT sg.*, sub.name AS subjectName, sub.code AS subjectCode
                        FROM student_grades sg JOIN subjects sub ON sub.id = sg.subjectId
                        WHERE sg.studentId = ?";
        $gradeParams = [$studentId];
        if ($schoolYear !== '') { $gradeSql .= " AND sg.schoolYear = ?"; $gradeParams[] = $schoolYear; }
        $gradeSql .= " ORDER BY sg.quarter, sub.name";
        $stmt = $pdo->prepare($gradeSql);
        $stmt->execute($gradeParams);
        $grades = $stmt->fetchAll();
        foreach ($grades as &$grade) {
            $grade['componentScores'] = $grade['componentScores']
                ? json_decode($grade['componentScores'], true) : [];
        }
        unset($grade);

        $attParams = [$studentId];
        $attWhere  = '';
        if ($schoolYear !== '') { $attWhere = " AND schoolYear = ?"; $attParams[] = $schoolYear; }
        $attStmt   = $pdo->prepare(
            "SELECT schoolYear, monthKey, dailyCodes, remarks
             FROM sf2_attendance_records WHERE studentId = ?$attWhere ORDER BY monthKey DESC"
        );
        $attStmt->execute($attParams);
        $attendance = $attStmt->fetchAll();
        foreach ($attendance as &$record) {
            $record['dailyCodes'] = $record['dailyCodes']
                ? json_decode($record['dailyCodes'], true) : [];
        }
        unset($record);

        $historyStmt = $pdo->prepare(
            "SELECT * FROM enrollment_history WHERE studentId = ? ORDER BY schoolYear DESC"
        );
        $historyStmt->execute([$studentId]);

        echo json_encode([
            'role'              => 'STUDENT',
            'student'           => $student,
            'schedules'         => $schedules,
            'grades'            => $grades,
            'attendance'        => $attendance,
            'enrollmentHistory' => $historyStmt->fetchAll(),
        ]);
        exit;
    }

    // ── TEACHER / ADVISER portal ─────────────────────────────────────────────
    if (in_array($user['role'], ['TEACHER', 'ADVISER'], true)) {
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
        $teacher['specialization'] = $teacher['specialization']
            ? json_decode($teacher['specialization'], true) : [];
        $teacher['availability'] = $teacher['availability']
            ? json_decode($teacher['availability'], true) : [];

        $scheduleSql    = "SELECT sc.*, sec.name AS sectionName, sec.gradeLevel, sec.room
                           FROM schedules sc JOIN sections sec ON sec.id = sc.sectionId
                           WHERE sc.teacherId = ?";
        $scheduleParams = [$teacherId];
        if ($schoolYear !== '') { $scheduleSql .= " AND sc.schoolYear = ?"; $scheduleParams[] = $schoolYear; }
        $scheduleSql .= " ORDER BY sc.startTime";
        $stmt = $pdo->prepare($scheduleSql);
        $stmt->execute($scheduleParams);
        $schedules = $stmt->fetchAll();

        $assignmentSql    = "SELECT ta.*, sub.name AS subjectName, sub.code AS subjectCode,
                                    sec.name AS sectionName, sec.gradeLevel, sec.room
                             FROM teaching_assignments ta
                             JOIN subjects sub ON sub.id = ta.subjectId
                             JOIN sections sec ON sec.id = ta.sectionId
                             WHERE ta.teacherId = ?";
        $assignmentParams = [$teacherId];
        if ($schoolYear !== '') { $assignmentSql .= " AND ta.schoolYear = ?"; $assignmentParams[] = $schoolYear; }
        $assignmentSql .= " ORDER BY sec.gradeLevel, sec.name";
        $stmt = $pdo->prepare($assignmentSql);
        $stmt->execute($assignmentParams);
        $assignments = $stmt->fetchAll();

        $advisorySql    = "SELECT * FROM sections WHERE adviserId = ?";
        $advisoryParams = [$teacherId];
        if ($schoolYear !== '') { $advisorySql .= " AND schoolYear = ?"; $advisoryParams[] = $schoolYear; }
        $stmt = $pdo->prepare($advisorySql);
        $stmt->execute($advisoryParams);
        $advisorySections = $stmt->fetchAll();

        echo json_encode([
            'role'             => $user['role'],
            'teacher'          => $teacher,
            'schedules'        => $schedules,
            'assignments'      => $assignments,
            'advisorySections' => $advisorySections,
        ]);
        exit;
    }

    // ── PARENT portal ────────────────────────────────────────────────────────
    if ($user['role'] === 'PARENT') {
        $childStmt = $pdo->prepare(
            "SELECT psl.studentId, psl.relationship,
                    s.firstName, s.middleName, s.lastName, s.lrn, s.gender,
                    s.gradeLevel, s.schoolYear, s.sectionId, s.enrollmentStatus,
                    sec.name AS sectionName, sec.room AS sectionRoom, sec.shift,
                    t.name AS adviserName
             FROM parent_student_links psl
             JOIN students s ON s.id = psl.studentId
             LEFT JOIN sections sec ON sec.id = s.sectionId AND sec.schoolYear = s.schoolYear
             LEFT JOIN teachers t ON t.id = sec.adviserId
             WHERE psl.parentUserId = ? AND psl.isActive = 1
             ORDER BY s.gradeLevel, s.lastName"
        );
        $childStmt->execute([$user['id']]);
        $children = $childStmt->fetchAll();

        $childData = [];
        foreach ($children as $child) {
            $sid   = $child['studentId'];
            $secId = $child['sectionId'];

            $gradeStmt = $pdo->prepare(
                "SELECT sg.quarter, sg.quarterGrade, sg.remarks,
                        sub.name AS subjectName, sub.code AS subjectCode, sub.learningArea
                 FROM student_grades sg JOIN subjects sub ON sub.id = sg.subjectId
                 WHERE sg.studentId = ? AND sg.schoolYear = ?
                 ORDER BY sub.name, sg.quarter"
            );
            $gradeStmt->execute([$sid, $schoolYear]);
            $grades = $gradeStmt->fetchAll();

            $subjectMap = [];
            foreach ($grades as $g) {
                $key = $g['subjectName'];
                if (!isset($subjectMap[$key])) {
                    $subjectMap[$key] = [
                        'subjectName'  => $g['subjectName'],
                        'subjectCode'  => $g['subjectCode'],
                        'learningArea' => $g['learningArea'],
                        'q1' => null, 'q2' => null, 'q3' => null, 'q4' => null,
                    ];
                }
                $subjectMap[$key]['q' . $g['quarter']] = $g['quarterGrade'];
            }
            foreach ($subjectMap as &$sub) {
                $qs = array_filter(
                    [$sub['q1'], $sub['q2'], $sub['q3'], $sub['q4']],
                    fn($v) => $v !== null
                );
                $sub['average'] = count($qs) > 0 ? round(array_sum($qs) / count($qs), 2) : null;
            }
            unset($sub);

            $schStmt = $pdo->prepare(
                "SELECT sc.subject, sc.startTime, sc.endTime, sc.days, t.name AS teacherName
                 FROM schedules sc LEFT JOIN teachers t ON t.id = sc.teacherId
                 WHERE sc.sectionId = ? AND sc.schoolYear = ? ORDER BY sc.startTime"
            );
            $schStmt->execute([$secId, $schoolYear]);

            $attStmt = $pdo->prepare(
                "SELECT monthKey, dailyCodes, remarks
                 FROM sf2_attendance_records
                 WHERE studentId = ? AND schoolYear = ? ORDER BY monthKey ASC"
            );
            $attStmt->execute([$sid, $schoolYear]);
            $attRows = $attStmt->fetchAll();
            foreach ($attRows as &$a) {
                $a['dailyCodes'] = $a['dailyCodes'] ? json_decode($a['dailyCodes'], true) : [];
            }
            unset($a);

            $histStmt = $pdo->prepare(
                "SELECT schoolYear, gradeLevel, status, enrolledAt, previousSchool
                 FROM enrollment_history WHERE studentId = ? ORDER BY schoolYear DESC"
            );
            $histStmt->execute([$sid]);

            $annStmt = $pdo->prepare(
                "SELECT a.id, a.title, a.body, a.createdAt, u.username AS postedBy,
                        EXISTS(SELECT 1 FROM notification_reads nr
                               WHERE nr.announcementId = a.id AND nr.userId = ?) AS isRead
                 FROM announcements a LEFT JOIN users u ON u.id = a.postedBy
                 WHERE a.isActive = 1 AND a.schoolYear = ?
                   AND (a.targetRole IS NULL OR a.targetRole IN ('PARENT','STUDENT'))
                   AND (a.targetGrade IS NULL OR a.targetGrade = ?)
                 ORDER BY a.createdAt DESC LIMIT 20"
            );
            $annStmt->execute([$user['id'], $schoolYear, $child['gradeLevel']]);

            $docStmt = $pdo->prepare(
                "SELECT documentType, copies, status, requestDate
                 FROM document_requests WHERE studentId = ? ORDER BY requestDate DESC LIMIT 10"
            );
            $docStmt->execute([$sid]);

            $childData[] = [
                'student'           => $child,
                'grades'            => array_values($subjectMap),
                'rawGrades'         => $grades,
                'schedules'         => $schStmt->fetchAll(),
                'attendance'        => $attRows,
                'enrollmentHistory' => $histStmt->fetchAll(),
                'announcements'     => $annStmt->fetchAll(),
                'documentRequests'  => $docStmt->fetchAll(),
            ];
        }

        echo json_encode(['role' => 'PARENT', 'children' => $childData]);
        exit;
    }

    // ── Fallback: department / service roles ─────────────────────────────────
    echo json_encode([
        'role' => $user['role'],
        'user' => [
            'id'       => $user['id'],
            'username' => $user['username'],
            'role'     => $user['role'],
        ],
    ]);

} catch (Throwable $e) {
    http_response_code(500);
    error_log('portal.php error: ' . $e->getMessage());
    echo json_encode(['error' => 'Portal server error']);
}
