<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(); // All authenticated users can read

try {
    if ($method === 'GET') {
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $sql = "SELECT * FROM calendar_events WHERE 1=1";
        $params = [];
        if ($schoolYear !== '') { $sql .= " AND schoolYear = ?"; $params[] = $schoolYear; }
        $sql .= " ORDER BY eventDate ASC";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    if ($method === 'POST') {
        requireApiUser(['ADMIN','PRINCIPAL']);
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? 'save'));

        if ($action === 'delete') {
            $id = trim((string)($data['id'] ?? ''));
            if (!$id) { http_response_code(400); echo json_encode(['error' => 'id required']); exit; }
            $pdo->prepare("DELETE FROM calendar_events WHERE id = ?")->execute([$id]);
            echo json_encode(['success' => true]);
            exit;
        }

        // Save
        $title      = trim((string)($data['title'] ?? ''));
        $eventDate  = trim((string)($data['eventDate'] ?? ''));
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        if (!$title || !$eventDate || !$schoolYear) {
            http_response_code(400); echo json_encode(['error' => 'title, eventDate, and schoolYear required']); exit;
        }
        $id = trim((string)($data['id'] ?? '')) ?: ('ce-' . uniqid());
        $pdo->prepare(
            "INSERT INTO calendar_events (id, schoolYear, title, description, eventDate, endDate, eventType, affectsAll, createdBy)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE title=VALUES(title), description=VALUES(description),
               eventDate=VALUES(eventDate), endDate=VALUES(endDate),
               eventType=VALUES(eventType), affectsAll=VALUES(affectsAll)"
        )->execute([
            $id, $schoolYear, $title,
            $data['description'] ?? null,
            $eventDate,
            $data['endDate'] ?? null,
            $data['eventType'] ?? 'SCHOOL_EVENT',
            !isset($data['affectsAll']) || $data['affectsAll'] ? 1 : 0,
            $user['id'],
        ]);
        logAuditEvent('SAVE', 'CALENDAR_EVENT', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
