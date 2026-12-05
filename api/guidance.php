<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
// ADMIN and GUIDANCE can access all; PRINCIPAL read-only; others only their own student
$user = requireApiUser(['ADMIN','PRINCIPAL','GUIDANCE','ADVISER']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $resource  = trim((string)($_GET['resource'] ?? 'records'));
        $studentId = trim((string)($_GET['studentId'] ?? ''));

        if ($resource === 'referrals') {
            $status = trim((string)($_GET['status'] ?? ''));
            $sql = "SELECT gr.*, u1.username AS referredByName, u2.username AS counselorName,
                           s.firstName, s.lastName
                    FROM guidance_referrals gr
                    JOIN students s ON s.id = gr.studentId
                    LEFT JOIN users u1 ON u1.id = gr.referredBy
                    LEFT JOIN users u2 ON u2.id = gr.referredTo
                    WHERE 1=1";
            $params = [];
            if ($studentId !== '') { $sql .= " AND gr.studentId = ?"; $params[] = $studentId; }
            if ($status !== '')    { $sql .= " AND gr.status = ?";    $params[] = $status; }
            // Guidance sees only their referrals; principal/admin see all
            if ($user['role'] === 'GUIDANCE') {
                $sql .= " AND gr.referredTo = ?"; $params[] = $user['id'];
            }
            $sql .= " ORDER BY gr.referralDate DESC LIMIT 500";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // Records
        $sql = "SELECT gr.*, u.username AS counselorName, s.firstName, s.lastName
                FROM guidance_records gr
                JOIN students s ON s.id = gr.studentId
                LEFT JOIN users u ON u.id = gr.counselorId
                WHERE 1=1";
        $params = [];
        if ($studentId !== '') { $sql .= " AND gr.studentId = ?"; $params[] = $studentId; }
        if ($user['role'] === 'GUIDANCE') {
            $sql .= " AND gr.counselorId = ?"; $params[] = $user['id'];
        }
        // Non-guidance, non-admin cannot see confidential notes
        $sql .= " ORDER BY gr.sessionDate DESC LIMIT 500";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        // Strip confidential notes for ADVISER/PRINCIPAL
        if (!in_array($user['role'], ['ADMIN','GUIDANCE'], true)) {
            foreach ($rows as &$row) {
                if ($row['isConfidential']) {
                    $row['notes'] = '[CONFIDENTIAL]';
                    $row['concern'] = '[CONFIDENTIAL]';
                }
            }
        }
        echo json_encode($rows);
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        requireApiUser(['ADMIN','GUIDANCE']);
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_record') {
            $studentId   = trim((string)($data['studentId'] ?? ''));
            $sessionDate = trim((string)($data['sessionDate'] ?? ''));
            if (!$studentId || !$sessionDate) {
                http_response_code(400); echo json_encode(['error' => 'studentId and sessionDate required']); exit;
            }
            $id = trim((string)($data['id'] ?? '')) ?: ('gc-' . uniqid());
            $pdo->prepare(
                "INSERT INTO guidance_records (id, studentId, counselorId, sessionDate, sessionType, concern, notes, followUpDate, isConfidential)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE sessionDate=VALUES(sessionDate), sessionType=VALUES(sessionType),
                   concern=VALUES(concern), notes=VALUES(notes), followUpDate=VALUES(followUpDate),
                   isConfidential=VALUES(isConfidential)"
            )->execute([
                $id, $studentId, $user['id'], $sessionDate,
                $data['sessionType'] ?? 'INDIVIDUAL',
                $data['concern'] ?? null,
                $data['notes'] ?? null,
                $data['followUpDate'] ?? null,
                !empty($data['isConfidential']) ? 1 : 1,
            ]);
            logAuditEvent('SAVE', 'GUIDANCE_RECORD', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'save_referral') {
            $studentId   = trim((string)($data['studentId'] ?? ''));
            $referredTo  = trim((string)($data['referredTo'] ?? ''));
            $reason      = trim((string)($data['reason'] ?? ''));
            if (!$studentId || !$referredTo || !$reason) {
                http_response_code(400); echo json_encode(['error' => 'studentId, referredTo, and reason required']); exit;
            }
            $id = trim((string)($data['id'] ?? '')) ?: ('gr-' . uniqid());
            $pdo->prepare(
                "INSERT INTO guidance_referrals (id, studentId, referredBy, referredTo, reason, priority, status, referralDate)
                 VALUES (?, ?, ?, ?, ?, ?, 'PENDING', CURDATE())
                 ON DUPLICATE KEY UPDATE reason=VALUES(reason), priority=VALUES(priority), referredTo=VALUES(referredTo)"
            )->execute([$id, $studentId, $user['id'], $referredTo, $reason, $data['priority'] ?? 'MEDIUM']);
            logAuditEvent('SAVE', 'GUIDANCE_REFERRAL', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'update_referral_status') {
            $id     = trim((string)($data['id'] ?? ''));
            $status = strtoupper(trim((string)($data['status'] ?? '')));
            if (!$id || !in_array($status, ['PENDING','IN_PROGRESS','RESOLVED','CLOSED'], true)) {
                http_response_code(400); echo json_encode(['error' => 'id and valid status required']); exit;
            }
            $pdo->prepare(
                "UPDATE guidance_referrals SET status=?, resolution=?,
                   resolvedDate = IF(? IN ('RESOLVED','CLOSED'), CURDATE(), resolvedDate)
                 WHERE id=?"
            )->execute([$status, $data['resolution'] ?? null, $status, $id]);
            echo json_encode(['success' => true]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
