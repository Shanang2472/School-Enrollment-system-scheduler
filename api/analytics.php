<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$user       = requireApiUser(['ADMIN','PRINCIPAL','REGISTRAR']);
$schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
$report     = trim((string)($_GET['report'] ?? 'overview'));

try {
    // ── Overview ──────────────────────────────────────────────────────────────
    if ($report === 'overview') {
        // Total enrollment
        $enroll = $pdo->prepare(
            "SELECT COUNT(*) AS total,
                    SUM(gender='Male') AS male, SUM(gender='Female') AS female
             FROM students WHERE schoolYear=? AND enrollmentStatus='ENROLLED'"
        );
        $enroll->execute([$schoolYear]);
        $enrollment = $enroll->fetch();

        // By grade level
        $byGrade = $pdo->prepare(
            "SELECT gradeLevel, COUNT(*) AS total,
                    SUM(gender='Male') AS male, SUM(gender='Female') AS female
             FROM students WHERE schoolYear=? AND enrollmentStatus='ENROLLED'
             GROUP BY gradeLevel ORDER BY gradeLevel"
        );
        $byGrade->execute([$schoolYear]);

        // By section
        $bySection = $pdo->prepare(
            "SELECT sec.name AS section, sec.gradeLevel, sec.adviserId,
                    COUNT(s.id) AS enrolled, sec.capacity,
                    t.name AS adviserName
             FROM sections sec
             LEFT JOIN students s ON s.sectionId = sec.id AND s.schoolYear = ? AND s.enrollmentStatus = 'ENROLLED'
             LEFT JOIN teachers t ON t.id = sec.adviserId
             WHERE sec.schoolYear = ?
             GROUP BY sec.id ORDER BY sec.gradeLevel, sec.name"
        );
        $bySection->execute([$schoolYear, $schoolYear]);

        // Teacher count
        $teacherCount = $pdo->query("SELECT COUNT(*) FROM teachers")->fetchColumn();

        // Transfer in/out
        $transfers = $pdo->prepare(
            "SELECT
               SUM(transferType = 'IN') AS transferIn,
               SUM(transferType = 'OUT') AS transferOut
             FROM student_transfers st
             JOIN students s ON s.id = st.studentId
             WHERE s.schoolYear = ?"
        );
        $transfers->execute([$schoolYear]);

        // Withdrawals
        $withdrawn = $pdo->prepare(
            "SELECT COUNT(*) FROM students WHERE schoolYear=? AND enrollmentStatus='WITHDRAWN'"
        );
        $withdrawn->execute([$schoolYear]);

        echo json_encode([
            'enrollment'   => $enrollment,
            'byGrade'      => $byGrade->fetchAll(),
            'bySection'    => $bySection->fetchAll(),
            'teacherCount' => (int)$teacherCount,
            'transfers'    => $transfers->fetch(),
            'withdrawn'    => (int)$withdrawn->fetchColumn(),
        ]);
        exit;
    }

    // ── Attendance ────────────────────────────────────────────────────────────
    if ($report === 'attendance') {
        $sectionId = trim((string)($_GET['sectionId'] ?? ''));
        $monthKey  = trim((string)($_GET['monthKey'] ?? ''));
        $sql = "SELECT monthKey, sectionId,
                       COUNT(DISTINCT studentId) AS students,
                       SUM(JSON_LENGTH(dailyCodes)) AS totalDays,
                       SUM(
                         (LENGTH(dailyCodes) - LENGTH(REPLACE(dailyCodes,'\"A\"',''))) / LENGTH('\"A\"')
                       ) AS totalAbsences
                FROM sf2_attendance_records
                WHERE schoolYear = ?";
        $params = [$schoolYear];
        if ($sectionId !== '') { $sql .= " AND sectionId = ?"; $params[] = $sectionId; }
        if ($monthKey !== '')  { $sql .= " AND monthKey = ?";  $params[] = $monthKey; }
        $sql .= " GROUP BY monthKey, sectionId ORDER BY monthKey, sectionId";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── Grades / Academic Performance ─────────────────────────────────────────
    if ($report === 'grades') {
        $sectionId = trim((string)($_GET['sectionId'] ?? ''));
        $subjectId = trim((string)($_GET['subjectId'] ?? ''));
        $quarter   = (int)($_GET['quarter'] ?? 0);

        $sql = "SELECT s.gradeLevel, s.name AS subjectName,
                       COUNT(sg.studentId) AS studentCount,
                       ROUND(AVG(sg.quarterGrade), 2) AS avgGrade,
                       SUM(sg.quarterGrade >= 75) AS passing,
                       SUM(sg.quarterGrade < 75) AS failing,
                       MIN(sg.quarterGrade) AS minGrade,
                       MAX(sg.quarterGrade) AS maxGrade
                FROM student_grades sg
                JOIN subjects s ON s.id = sg.subjectId
                WHERE sg.schoolYear = ? AND sg.quarterGrade IS NOT NULL";
        $params = [$schoolYear];
        if ($sectionId !== '') { $sql .= " AND sg.sectionId = ?"; $params[] = $sectionId; }
        if ($subjectId !== '') { $sql .= " AND sg.subjectId = ?"; $params[] = $subjectId; }
        if ($quarter > 0)      { $sql .= " AND sg.quarter = ?";   $params[] = $quarter; }
        $sql .= " GROUP BY s.id ORDER BY s.gradeLevel, s.name";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── Promotion ─────────────────────────────────────────────────────────────
    if ($report === 'promotion') {
        $sql = "SELECT gradeLevel,
                       COUNT(*) AS total,
                       SUM(action='PROMOTED') AS promoted,
                       SUM(action='RETAINED') AS retained,
                       SUM(action='GRADUATED') AS graduated,
                       SUM(action='DROPPED') AS dropped,
                       SUM(action='TRANSFERRED') AS transferred,
                       ROUND(AVG(generalAverage), 2) AS avgGrade
                FROM promotion_records WHERE schoolYear = ?
                GROUP BY gradeLevel ORDER BY gradeLevel";
        $stmt = $pdo->prepare($sql);
        $stmt->execute([$schoolYear]);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── Health ────────────────────────────────────────────────────────────────
    if ($report === 'health') {
        // Only ADMIN can access health analytics
        if (!in_array($user['role'], ['ADMIN','PRINCIPAL'], true)) {
            http_response_code(403); echo json_encode(['error' => 'Permission denied']); exit;
        }
        $stmt = $pdo->prepare(
            "SELECT gradeLevel, COUNT(*) AS total,
                    SUM(bmiStatus = 'Normal') AS normal,
                    SUM(bmiStatus = 'Overweight') AS overweight,
                    SUM(bmiStatus = 'Obese') AS obese,
                    SUM(bmiStatus = 'Underweight') AS underweight,
                    ROUND(AVG(heightCm), 1) AS avgHeight,
                    ROUND(AVG(weightKg), 1) AS avgWeight
             FROM sf8_data WHERE schoolYear = ?
             GROUP BY gradeLevel ORDER BY gradeLevel"
        );
        $stmt->execute([$schoolYear]);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── Library ───────────────────────────────────────────────────────────────
    if ($report === 'library') {
        $stats = $pdo->query(
            "SELECT COUNT(*) AS totalBooks,
                    SUM(availableCopies) AS available,
                    SUM(totalCopies - availableCopies) AS borrowed
             FROM library_books WHERE isActive = 1"
        )->fetch();
        $recent = $pdo->query(
            "SELECT lt.*, b.title FROM library_transactions lt
             JOIN library_books b ON b.id = lt.bookId
             WHERE lt.status = 'BORROWED'
             ORDER BY lt.borrowedAt DESC LIMIT 50"
        )->fetchAll();
        echo json_encode(['stats' => $stats, 'borrowed' => $recent]);
        exit;
    }

    echo json_encode(['error' => 'Unknown report type']);
} catch (Throwable $e) {
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
