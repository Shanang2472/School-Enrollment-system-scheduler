<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(); // all authenticated users may read

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $unreadOnly = !empty($_GET['unreadOnly']);

        $sql  = "SELECT a.*, u.username AS postedByUsername FROM announcements a
                 LEFT JOIN users u ON u.id = a.postedBy
                 WHERE a.isActive = 1";
        $params = [];

        if ($schoolYear !== '') { $sql .= " AND a.schoolYear = ?"; $params[] = $schoolYear; }

        // Filter by role visibility
        if (!in_array($user['role'], ['ADMIN','PRINCIPAL'], true)) {
            $sql .= " AND (a.targetRole IS NULL OR a.targetRole = ?)";
            $params[] = $user['role'];
        }

        $sql .= " ORDER BY a.createdAt DESC LIMIT 200";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();

        // Attach read status per announcement
        $readStmt = $pdo->prepare(
            "SELECT announcementId FROM notification_reads WHERE userId = ?"
        );
        $readStmt->execute([$user['id']]);
        $readSet = array_column($readStmt->fetchAll(PDO::FETCH_ASSOC), 'announcementId');
        $readSet = array_flip($readSet);

        foreach ($rows as &$row) {
            $row['isRead'] = isset($readSet[$row['id']]);
        }

        if ($unreadOnly) {
            $rows = array_values(array_filter($rows, fn($r) => !$r['isRead']));
        }

        echo json_encode($rows);
        exit;
    }

    // ── POST (create / mark-read) ─────────────────────────────────────────────
    if ($method === 'POST') {
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? 'create'));

        if ($action === 'mark_read') {
            $annId = trim((string)($data['id'] ?? ''));
            if ($annId === '') {
                http_response_code(400); echo json_encode(['error' => 'Announcement id required']); exit;
            }
            $rid = 'nr-' . substr(md5($user['id'] . $annId), 0, 20);
            $pdo->prepare(
                "INSERT IGNORE INTO notification_reads (id, announcementId, userId) VALUES (?, ?, ?)"
            )->execute([$rid, $annId, $user['id']]);
            echo json_encode(['success' => true]);
            exit;
        }

        // Create
        requireApiUser(['ADMIN','PRINCIPAL']);
        $title      = trim((string)($data['title'] ?? ''));
        $body       = trim((string)($data['body'] ?? ''));
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        if ($title === '' || $body === '' || $schoolYear === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Title, body, and school year are required']);
            exit;
        }
        $id = 'ann-' . uniqid();
        $pdo->prepare(
            "INSERT INTO announcements (id, title, body, targetRole, targetGrade, schoolYear, postedBy)
             VALUES (?, ?, ?, ?, ?, ?, ?)"
        )->execute([
            $id, $title, $body,
            $data['targetRole'] ?? null,
            $data['targetGrade'] ?? null,
            $schoolYear,
            $user['id'],
        ]);
        logAuditEvent('CREATE', 'ANNOUNCEMENT', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    // ── DELETE ────────────────────────────────────────────────────────────────
    if ($method === 'DELETE') {
        requireApiUser(['ADMIN','PRINCIPAL']);
        $id = trim((string)($_GET['id'] ?? ''));
        if ($id === '') { http_response_code(400); echo json_encode(['error' => 'id required']); exit; }
        $pdo->prepare("UPDATE announcements SET isActive = 0 WHERE id = ?")->execute([$id]);
        logAuditEvent('DELETE', 'ANNOUNCEMENT', $id);
        echo json_encode(['success' => true]);
        exit;
    }

    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}
