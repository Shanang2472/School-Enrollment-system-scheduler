<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','ADVISER','REGISTRAR']);

// Grade level progression map
function nextGradeLevel(string $grade): ?string {
    $map = [
        'Kindergarten' => 'Grade 1', 'Grade 1' => 'Grade 2', 'Grade 2' => 'Grade 3',
        'Grade 3' => 'Grade 4', 'Grade 4' => 'Grade 5', 'Grade 5' => 'Grade 6',
        'Grade 6' => 'Grade 7', 'Grade 7' => 'Grade 8', 'Grade 8' => 'Grade 9',
        'Grade 9' => 'Grade 10', 'Grade 10' => null, 'Grade 11' => 'Grade 12', 'Grade 12' => null,
    ];
    return $map[$grade] ?? null;
}

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $sectionId  = trim((string)($_GET['sectionId'] ?? ''));
        $gradeLevel = trim((string)($_GET['gradeLevel'] ?? ''));

        $resource = trim((string)($_GET['resource'] ?? 'summary'));

        if ($resource === 'records') {
            $sql = "SELECT pr.*, s.firstName, s.lastName, s.lrn, sec.name AS sectionName
                    FROM promotion_records pr
                    JOIN students s ON s.id = pr.studentId
                    LEFT JOIN sections sec ON sec.id = pr.sectionId
                    WHERE 1=1";
            $params = [];
            if ($schoolYear !== '') { $sql .= " AND pr.schoolYear = ?"; $params[] = $schoolYear; }
            if ($gradeLevel !== '') { $sql .= " AND pr.gradeLevel = ?"; $params[] = $gradeLevel; }
            if ($sectionId !== '')  { $sql .= " AND pr.sectionId = ?";  $params[] = $sectionId; }
            $sql .= " ORDER BY s.lastName, s.firstName";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // Summary: students with grades for evaluation
        if ($schoolYear !== '' && $sectionId !== '') {
            // Fetch students in section
            $students = $pdo->prepare(
                "SELECT s.id, s.firstName, s.middleName, s.lastName, s.lrn, s.gradeLevel,
                        s.generalAverage, s.actionTaken, s.enrollmentStatus
                 FROM students s
                 WHERE s.sectionId = ? AND s.schoolYear = ?
                 ORDER BY s.lastName, s.firstName"
            );
            $students->execute([$sectionId, $schoolYear]);
            $studentRows = $students->fetchAll();

            // Fetch existing promotion records
            $existing = $pdo->prepare(
                "SELECT studentId, action, generalAverage FROM promotion_records
                 WHERE schoolYear = ? AND sectionId = ?"
            );
            $existing->execute([$schoolYear, $sectionId]);
            $existingMap = [];
            foreach ($existing->fetchAll() as $r) {
                $existingMap[$r['studentId']] = $r;
            }

            foreach ($studentRows as &$s) {
                $s['promotionRecord'] = $existingMap[$s['id']] ?? null;
            }

            echo json_encode($studentRows);
            exit;
        }

        echo json_encode([]);
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        requireApiUser(['ADMIN','PRINCIPAL']);
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_promotion') {
            $rows       = is_array($data['records'] ?? null) ? $data['records'] : [];
            $schoolYear = trim((string)($data['schoolYear'] ?? ''));
            $sectionId  = trim((string)($data['sectionId'] ?? ''));
            if (!$schoolYear || !$sectionId) {
                http_response_code(400); echo json_encode(['error' => 'schoolYear and sectionId required']); exit;
            }

            $pdo->beginTransaction();
            $stmt = $pdo->prepare(
                "INSERT INTO promotion_records (id, studentId, schoolYear, gradeLevel, sectionId, generalAverage, action, nextGradeLevel, processedBy, remarks)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE generalAverage=VALUES(generalAverage), action=VALUES(action),
                   nextGradeLevel=VALUES(nextGradeLevel), processedBy=VALUES(processedBy), remarks=VALUES(remarks)"
            );
            foreach ($rows as $row) {
                $studentId  = trim((string)($row['studentId'] ?? ''));
                $gradeLevel = trim((string)($row['gradeLevel'] ?? ''));
                $promAction = strtoupper(trim((string)($row['action'] ?? 'PROMOTED')));
                if (!$studentId || !$gradeLevel) continue;
                if (!in_array($promAction, ['PROMOTED','RETAINED','GRADUATED','TRANSFERRED','DROPPED','COMPLETED'], true)) {
                    $promAction = 'PROMOTED';
                }
                $nextGrade = in_array($promAction, ['PROMOTED','GRADUATED','COMPLETED'], true)
                    ? nextGradeLevel($gradeLevel)
                    : null;
                $id = 'pr-' . substr(md5($studentId . $schoolYear), 0, 20);
                $stmt->execute([
                    $id, $studentId, $schoolYear, $gradeLevel, $sectionId,
                    $row['generalAverage'] ?? null, $promAction, $nextGrade,
                    $user['id'], $row['remarks'] ?? null,
                ]);
                // Update student record
                $pdo->prepare(
                    "UPDATE students SET actionTaken=?, generalAverage=? WHERE id=? AND schoolYear=?"
                )->execute([$promAction, $row['generalAverage'] ?? null, $studentId, $schoolYear]);
            }
            $pdo->commit();
            logAuditEvent('SAVE_PROMOTION', 'PROMOTION', $sectionId);
            echo json_encode(['success' => true, 'count' => count($rows)]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
