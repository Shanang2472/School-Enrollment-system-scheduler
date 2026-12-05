<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = $method === 'GET'
    ? requireApiUser(['ADMIN', 'ADVISER', 'PRINCIPAL'])
    : requireApiUser(['ADMIN', 'ADVISER', 'PRINCIPAL']);

try {
    if ($method === 'GET') {
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $sectionId = trim((string)($_GET['sectionId'] ?? ''));
        $subjectId = trim((string)($_GET['subjectId'] ?? ''));
        $quarter = (int)($_GET['quarter'] ?? 1);

        if ($schoolYear === '' || $sectionId === '' || $subjectId === '' || $quarter < 1 || $quarter > 4) {
            http_response_code(400);
            echo json_encode(['error' => 'schoolYear, sectionId, subjectId, and quarter are required']);
            exit;
        }

        $componentStmt = $pdo->prepare(
            "SELECT * FROM grade_components
             WHERE schoolYear = ? AND sectionId = ? AND subjectId = ? AND quarter = ?
             ORDER BY sortOrder, name"
        );
        $componentStmt->execute([$schoolYear, $sectionId, $subjectId, $quarter]);
        $components = $componentStmt->fetchAll();

        $gradeStmt = $pdo->prepare(
            "SELECT sg.*, s.firstName, s.middleName, s.lastName, s.gender
             FROM student_grades sg
             JOIN students s ON s.id = sg.studentId
             WHERE sg.schoolYear = ? AND sg.sectionId = ? AND sg.subjectId = ? AND sg.quarter = ?
             ORDER BY s.lastName, s.firstName"
        );
        $gradeStmt->execute([$schoolYear, $sectionId, $subjectId, $quarter]);
        $grades = $gradeStmt->fetchAll();
        foreach ($grades as &$grade) {
            $grade['componentScores'] = $grade['componentScores']
                ? json_decode($grade['componentScores'], true)
                : [];
        }

        $lockStmt = $pdo->prepare(
            "SELECT * FROM grade_period_locks
             WHERE schoolYear = ? AND sectionId = ? AND subjectId = ? AND quarter = ?"
        );
        $lockStmt->execute([$schoolYear, $sectionId, $subjectId, $quarter]);

        echo json_encode([
            'components' => $components,
            'grades' => $grades,
            'lock' => $lockStmt->fetch() ?: null,
        ]);
        exit;
    }

    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $action = trim((string)($data['action'] ?? ''));

    if ($action === 'save_component') {
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        $sectionId = trim((string)($data['sectionId'] ?? ''));
        $subjectId = trim((string)($data['subjectId'] ?? ''));
        $quarter = (int)($data['quarter'] ?? 0);
        $name = trim((string)($data['name'] ?? ''));
        $maxScore = (float)($data['maxScore'] ?? 0);
        $weight = (float)($data['weight'] ?? 0);
        if ($schoolYear === '' || $sectionId === '' || $subjectId === '' || $quarter < 1 || $quarter > 4 || $name === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Complete school year, section, subject, quarter, and component name']);
            exit;
        }
        if ($maxScore <= 0 || $weight < 0 || $weight > 100) {
            http_response_code(400);
            echo json_encode(['error' => 'Maximum score must be positive and weight must be between 0 and 100']);
            exit;
        }

        $lockStmt = $pdo->prepare(
            "SELECT status FROM grade_period_locks
             WHERE schoolYear = ? AND sectionId = ? AND subjectId = ? AND quarter = ?"
        );
        $lockStmt->execute([$schoolYear, $sectionId, $subjectId, $quarter]);
        $lockStatus = $lockStmt->fetchColumn();
        if (in_array($lockStatus, ['LOCKED', 'APPROVED'], true) && $user['role'] !== 'PRINCIPAL' && $user['role'] !== 'ADMIN') {
            http_response_code(409);
            echo json_encode(['error' => 'This grading period is locked']);
            exit;
        }

        $id = trim((string)($data['id'] ?? ''));
        $id = $id !== '' ? $id : 'gc-' . uniqid();
        $sortOrder = (int)($data['sortOrder'] ?? 0);
        $stmt = $pdo->prepare(
            "INSERT INTO grade_components
             (id, schoolYear, sectionId, subjectId, quarter, name, maxScore, weight, sortOrder)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE name=VALUES(name), maxScore=VALUES(maxScore), weight=VALUES(weight), sortOrder=VALUES(sortOrder)"
        );
        $stmt->execute([$id, $schoolYear, $sectionId, $subjectId, $quarter, $name, $maxScore, $weight, $sortOrder]);
        logAuditEvent('SAVE', 'GRADE_COMPONENT', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    if ($action === 'save_grades') {
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        $sectionId = trim((string)($data['sectionId'] ?? ''));
        $subjectId = trim((string)($data['subjectId'] ?? ''));
        $quarter = (int)($data['quarter'] ?? 0);
        $rows = is_array($data['grades'] ?? null) ? $data['grades'] : [];
        if ($schoolYear === '' || $sectionId === '' || $subjectId === '' || $quarter < 1 || $quarter > 4) {
            http_response_code(400);
            echo json_encode(['error' => 'Complete grade context is required']);
            exit;
        }

        $lockStmt = $pdo->prepare(
            "SELECT status FROM grade_period_locks
             WHERE schoolYear = ? AND sectionId = ? AND subjectId = ? AND quarter = ?"
        );
        $lockStmt->execute([$schoolYear, $sectionId, $subjectId, $quarter]);
        $lockStatus = $lockStmt->fetchColumn();
        if (in_array($lockStatus, ['LOCKED', 'APPROVED'], true)) {
            http_response_code(409);
            echo json_encode(['error' => 'This grading period is locked']);
            exit;
        }

        $stmt = $pdo->prepare(
            "INSERT INTO student_grades
             (id, schoolYear, sectionId, subjectId, studentId, quarter, componentScores, quarterGrade, remarks, updatedBy)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE componentScores=VALUES(componentScores), quarterGrade=VALUES(quarterGrade),
               remarks=VALUES(remarks), updatedBy=VALUES(updatedBy)"
        );
        $pdo->beginTransaction();
        foreach ($rows as $row) {
            $studentId = trim((string)($row['studentId'] ?? ''));
            if ($studentId === '') continue;
            $quarterGrade = isset($row['quarterGrade']) && $row['quarterGrade'] !== ''
                ? (float)$row['quarterGrade']
                : null;
            if ($quarterGrade !== null && ($quarterGrade < 0 || $quarterGrade > 100)) {
                $pdo->rollBack();
                http_response_code(400);
                echo json_encode(['error' => 'Quarter grades must be between 0 and 100']);
                exit;
            }
            $id = md5($schoolYear . '|' . $sectionId . '|' . $subjectId . '|' . $studentId . '|' . $quarter);
            $scores = is_array($row['componentScores'] ?? null) ? $row['componentScores'] : [];
            $stmt->execute([
                $id, $schoolYear, $sectionId, $subjectId, $studentId, $quarter,
                json_encode($scores), $quarterGrade,
                trim((string)($row['remarks'] ?? '')) ?: null,
                $user['id'],
            ]);
        }
        $pdo->commit();
        logAuditEvent('SAVE', 'STUDENT_GRADES', $sectionId . ':' . $subjectId . ':Q' . $quarter);
        echo json_encode(['success' => true, 'savedCount' => count($rows)]);
        exit;
    }

    if ($action === 'set_lock') {
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        $sectionId = trim((string)($data['sectionId'] ?? ''));
        $subjectId = trim((string)($data['subjectId'] ?? ''));
        $quarter = (int)($data['quarter'] ?? 0);
        $status = strtoupper(trim((string)($data['status'] ?? '')));
        if ($status === 'APPROVED' && $user['role'] !== 'PRINCIPAL' && $user['role'] !== 'ADMIN') {
            http_response_code(403);
            echo json_encode(['error' => 'Only principals or administrators can approve grades']);
            exit;
        }
        if (!in_array($status, ['OPEN', 'LOCKED', 'APPROVED'], true)) {
            http_response_code(400);
            echo json_encode(['error' => 'Invalid grade period status']);
            exit;
        }
        $id = md5($schoolYear . '|' . $sectionId . '|' . $subjectId . '|' . $quarter);
        $stmt = $pdo->prepare(
            "INSERT INTO grade_period_locks
             (id, schoolYear, sectionId, subjectId, quarter, status, lockedBy, lockedAt, approvedBy, approvedAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE status=VALUES(status),
               lockedBy=IF(VALUES(status)='LOCKED', VALUES(lockedBy), lockedBy),
               lockedAt=IF(VALUES(status)='LOCKED', VALUES(lockedAt), lockedAt),
               approvedBy=IF(VALUES(status)='APPROVED', VALUES(approvedBy), approvedBy),
               approvedAt=IF(VALUES(status)='APPROVED', VALUES(approvedAt), approvedAt)"
        );
        $now = date('Y-m-d H:i:s');
        $stmt->execute([
            $id, $schoolYear, $sectionId, $subjectId, $quarter, $status,
            $status === 'LOCKED' ? $user['id'] : null,
            $status === 'LOCKED' ? $now : null,
            $status === 'APPROVED' ? $user['id'] : null,
            $status === 'APPROVED' ? $now : null,
        ]);
        logAuditEvent('CHANGE_STATUS', 'GRADE_PERIOD', $id . ':' . $status);
        echo json_encode(['success' => true, 'status' => $status]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['error' => 'Unknown grade action']);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500);
    echo json_encode(['error' => 'Grade server error: ' . $e->getMessage()]);
}
