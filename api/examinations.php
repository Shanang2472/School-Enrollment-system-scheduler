<?php
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json');
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','ADVISER','TEACHER']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $resource   = trim((string)($_GET['resource'] ?? 'exams'));
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $sectionId  = trim((string)($_GET['sectionId'] ?? ''));
        $subjectId  = trim((string)($_GET['subjectId'] ?? ''));
        $examId     = trim((string)($_GET['examId'] ?? ''));

        if ($resource === 'results' && $examId !== '') {
            $stmt = $pdo->prepare(
                "SELECT er.*, s.firstName, s.lastName, s.gender
                 FROM exam_results er JOIN students s ON s.id = er.studentId
                 WHERE er.examinationId = ?
                 ORDER BY s.lastName, s.firstName"
            );
            $stmt->execute([$examId]);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // Exam list
        $sql = "SELECT e.*, s.name AS subjectName, s.code AS subjectCode,
                       sec.name AS sectionName, u.username AS createdByName
                FROM examinations e
                LEFT JOIN subjects s ON s.id = e.subjectId
                LEFT JOIN sections sec ON sec.id = e.sectionId
                LEFT JOIN users u ON u.id = e.createdBy
                WHERE 1=1";
        $params = [];
        if ($schoolYear !== '') { $sql .= " AND e.schoolYear = ?"; $params[] = $schoolYear; }
        if ($sectionId !== '')  { $sql .= " AND (e.sectionId = ? OR e.sectionId IS NULL)"; $params[] = $sectionId; }
        if ($subjectId !== '')  { $sql .= " AND e.subjectId = ?"; $params[] = $subjectId; }
        $sql .= " ORDER BY e.examDate DESC, e.createdAt DESC LIMIT 300";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_exam') {
            $title      = trim((string)($data['title'] ?? ''));
            $schoolYear = trim((string)($data['schoolYear'] ?? ''));
            $subjectId  = trim((string)($data['subjectId'] ?? ''));
            $gradeLevel = trim((string)($data['gradeLevel'] ?? ''));
            $quarter    = (int)($data['quarter'] ?? 1);
            if (!$title || !$schoolYear || !$subjectId || !$gradeLevel || $quarter < 1 || $quarter > 4) {
                http_response_code(400);
                echo json_encode(['error' => 'title, schoolYear, subjectId, gradeLevel, and quarter(1-4) required']);
                exit;
            }
            $id = trim((string)($data['id'] ?? '')) ?: ('ex-' . uniqid());
            $sectionId = trim((string)($data['sectionId'] ?? ''));
            if ($sectionId === '') $sectionId = null;
            $pdo->prepare(
                "INSERT INTO examinations (id, schoolYear, gradeLevel, sectionId, subjectId, quarter, examType, title, examDate, duration, totalItems, totalPoints, instructions, createdBy, isPublished)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE title=VALUES(title), examDate=VALUES(examDate),
                   examType=VALUES(examType), duration=VALUES(duration),
                   totalItems=VALUES(totalItems), totalPoints=VALUES(totalPoints),
                   instructions=VALUES(instructions),
                   isPublished=VALUES(isPublished)"
            )->execute([
                $id, $schoolYear, $gradeLevel,
                $sectionId, $subjectId, $quarter,
                $data['examType'] ?? 'PERIODICAL',
                $title,
                $data['examDate'] ?? null,
                $data['duration'] ?? null,
                (int)($data['totalItems'] ?? 0),
                (float)($data['totalPoints'] ?? 100),
                $data['instructions'] ?? null,
                $user['id'],
                !empty($data['isPublished']) ? 1 : 0,
            ]);
            logAuditEvent('SAVE', 'EXAMINATION', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'save_results') {
            $examId = trim((string)($data['examId'] ?? ''));
            $rows   = is_array($data['results'] ?? null) ? $data['results'] : [];
            if (!$examId) { http_response_code(400); echo json_encode(['error' => 'examId required']); exit; }

            // Verify exam exists
            $examCheck = $pdo->prepare("SELECT totalPoints FROM examinations WHERE id = ?");
            $examCheck->execute([$examId]);
            $exam = $examCheck->fetch();
            if (!$exam) { http_response_code(404); echo json_encode(['error' => 'Exam not found']); exit; }

            $pdo->beginTransaction();
            $stmt = $pdo->prepare(
                "INSERT INTO exam_results (id, examinationId, studentId, score, percentage, remarks)
                 VALUES (?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE score=VALUES(score), percentage=VALUES(percentage), remarks=VALUES(remarks)"
            );
            foreach ($rows as $row) {
                $sid = trim((string)($row['studentId'] ?? ''));
                if (!$sid) continue;
                $score = isset($row['score']) && $row['score'] !== '' ? (float)$row['score'] : null;
                if ($score !== null && $score > (float)$exam['totalPoints']) {
                    $pdo->rollBack();
                    http_response_code(400);
                    echo json_encode(['error' => "Score exceeds total points ({$exam['totalPoints']})"]);
                    exit;
                }
                $id = 'er-' . substr(md5($examId . $sid), 0, 20);
                $pct = null;
                if ($score !== null && (float)$exam['totalPoints'] > 0) {
                    $pct = round(($score / (float)$exam['totalPoints']) * 100, 2);
                }
                $stmt->execute([$id, $examId, $sid, $score, $pct, $row['remarks'] ?? null]);
            }
            $pdo->commit();
            logAuditEvent('SAVE_RESULTS', 'EXAMINATION', $examId);
            echo json_encode(['success' => true, 'count' => count($rows)]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    // ── DELETE ────────────────────────────────────────────────────────────────
    if ($method === 'DELETE') {
        if (!in_array($user['role'], ['ADMIN','PRINCIPAL','TEACHER'], true)) {
            http_response_code(403);
            echo json_encode(['error' => 'You are not allowed to delete examinations']);
            exit;
        }
        $id = trim((string)($_GET['id'] ?? ''));
        if (!$id) { http_response_code(400); echo json_encode(['error' => 'id required']); exit; }
        $examStmt = $pdo->prepare("SELECT createdBy FROM examinations WHERE id = ?");
        $examStmt->execute([$id]);
        $exam = $examStmt->fetch();
        if (!$exam) { http_response_code(404); echo json_encode(['error' => 'Exam not found']); exit; }
        if ($user['role'] === 'TEACHER' && (string)$exam['createdBy'] !== (string)$user['id']) {
            http_response_code(403);
            echo json_encode(['error' => 'Teachers may only delete examinations they created']);
            exit;
        }
        // Only delete if no results exist
        $count = $pdo->prepare("SELECT COUNT(*) FROM exam_results WHERE examinationId = ?");
        $count->execute([$id]);
        if ((int)$count->fetchColumn() > 0) {
            http_response_code(409);
            echo json_encode(['error' => 'Cannot delete an exam that has recorded results']);
            exit;
        }
        $submissionCount = $pdo->prepare("SELECT COUNT(*) FROM exam_submissions WHERE examinationId = ?");
        $submissionCount->execute([$id]);
        if ((int)$submissionCount->fetchColumn() > 0) {
            http_response_code(409);
            echo json_encode(['error' => 'Cannot delete an exam that has online submissions']);
            exit;
        }
        $pdo->prepare("DELETE FROM examinations WHERE id = ?")->execute([$id]);
        logAuditEvent('DELETE', 'EXAMINATION', $id);
        echo json_encode(['success' => true]);
        exit;
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
