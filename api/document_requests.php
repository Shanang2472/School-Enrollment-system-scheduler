<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','REGISTRAR','STUDENT','ADVISER']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $studentId = trim((string)($_GET['studentId'] ?? ''));
        $status    = trim((string)($_GET['status'] ?? ''));

        $sql = "SELECT dr.*, s.firstName, s.lastName, s.lrn, u.username AS processedByName
                FROM document_requests dr
                JOIN students s ON s.id = dr.studentId
                LEFT JOIN users u ON u.id = dr.processedBy
                WHERE 1=1";
        $params = [];

        // Students only see their own requests
        if ($user['role'] === 'STUDENT') {
            $sql .= " AND dr.requestedBy = ?"; $params[] = $user['id'];
        } elseif ($studentId !== '') {
            $sql .= " AND dr.studentId = ?"; $params[] = $studentId;
        }

        if ($status !== '') { $sql .= " AND dr.status = ?"; $params[] = $status; }
        $sql .= " ORDER BY dr.createdAt DESC LIMIT 500";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? 'submit'));

        if ($action === 'submit') {
            $studentId    = trim((string)($data['studentId'] ?? ''));
            $documentType = trim((string)($data['documentType'] ?? ''));
            if (!$studentId || !$documentType) {
                http_response_code(400); echo json_encode(['error' => 'studentId and documentType required']); exit;
            }
            $id = 'dr-' . uniqid();
            $pdo->prepare(
                "INSERT INTO document_requests (id, studentId, requestedBy, documentType, purpose, copies, requestDate)
                 VALUES (?, ?, ?, ?, ?, ?, CURDATE())"
            )->execute([
                $id, $studentId, $user['id'], $documentType,
                $data['purpose'] ?? null, max(1, (int)($data['copies'] ?? 1)),
            ]);
            logAuditEvent('SUBMIT', 'DOCUMENT_REQUEST', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'update_status') {
            requireApiUser(['ADMIN','REGISTRAR','PRINCIPAL']);
            $id     = trim((string)($data['id'] ?? ''));
            $status = strtoupper(trim((string)($data['status'] ?? '')));
            if (!$id || !in_array($status, ['PENDING','PROCESSING','READY','RELEASED','CANCELLED'], true)) {
                http_response_code(400); echo json_encode(['error' => 'id and valid status required']); exit;
            }
            $pdo->prepare(
                "UPDATE document_requests
                 SET status=?, processedBy=?, notes=COALESCE(?,notes),
                     releasedDate=IF(?='RELEASED', CURDATE(), releasedDate),
                     releasedTo=COALESCE(?,releasedTo)
                 WHERE id=?"
            )->execute([
                $status, $user['id'],
                $data['notes'] ?? null,
                $status,
                $data['releasedTo'] ?? null,
                $id,
            ]);
            logAuditEvent('UPDATE_STATUS', 'DOCUMENT_REQUEST', $id . ':' . $status);
            echo json_encode(['success' => true]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
