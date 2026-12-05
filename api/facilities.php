<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','MAINTENANCE','ADVISER']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $resource = trim((string)($_GET['resource'] ?? 'classrooms'));

        if ($resource === 'buildings') {
            echo json_encode($pdo->query("SELECT * FROM buildings WHERE isActive=1 ORDER BY name")->fetchAll());
            exit;
        }

        if ($resource === 'assets') {
            $classroomId = trim((string)($_GET['classroomId'] ?? ''));
            $sql = "SELECT a.*, c.name AS classroomName FROM assets a
                    LEFT JOIN classrooms c ON c.id = a.classroomId
                    WHERE a.isActive = 1";
            $params = [];
            if ($classroomId !== '') { $sql .= " AND a.classroomId = ?"; $params[] = $classroomId; }
            $sql .= " ORDER BY a.name";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        if ($resource === 'requests') {
            $status = trim((string)($_GET['status'] ?? ''));
            $sql = "SELECT mr.*, c.name AS classroomName, a.name AS assetName,
                           u1.username AS requestedByName, u2.username AS assignedToName
                    FROM maintenance_requests mr
                    LEFT JOIN classrooms c ON c.id = mr.classroomId
                    LEFT JOIN assets a ON a.id = mr.assetId
                    LEFT JOIN users u1 ON u1.id = mr.requestedBy
                    LEFT JOIN users u2 ON u2.id = mr.assignedTo
                    WHERE 1=1";
            $params = [];
            if ($status !== '') { $sql .= " AND mr.status = ?"; $params[] = $status; }
            $sql .= " ORDER BY mr.createdAt DESC LIMIT 500";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // Classrooms
        $sql = "SELECT cl.*, b.name AS buildingName
                FROM classrooms cl LEFT JOIN buildings b ON b.id = cl.buildingId
                WHERE cl.isActive = 1 ORDER BY cl.name";
        echo json_encode($pdo->query($sql)->fetchAll());
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_classroom') {
            requireApiUser(['ADMIN','MAINTENANCE']);
            $name = trim((string)($data['name'] ?? ''));
            if (!$name) { http_response_code(400); echo json_encode(['error' => 'name required']); exit; }
            $id = trim((string)($data['id'] ?? '')) ?: ('cl-' . uniqid());
            $pdo->prepare(
                "INSERT INTO classrooms (id, buildingId, name, roomNumber, floor, capacity, roomType)
                 VALUES (?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE buildingId=VALUES(buildingId), name=VALUES(name),
                   roomNumber=VALUES(roomNumber), floor=VALUES(floor),
                   capacity=VALUES(capacity), roomType=VALUES(roomType)"
            )->execute([
                $id, $data['buildingId'] ?? null, $name,
                $data['roomNumber'] ?? null, $data['floor'] ?? null,
                (int)($data['capacity'] ?? 40),
                $data['roomType'] ?? 'CLASSROOM',
            ]);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'save_asset') {
            requireApiUser(['ADMIN','MAINTENANCE']);
            $name = trim((string)($data['name'] ?? ''));
            $code = trim((string)($data['assetCode'] ?? ''));
            if (!$name || !$code) { http_response_code(400); echo json_encode(['error' => 'name and assetCode required']); exit; }
            $id = trim((string)($data['id'] ?? '')) ?: ('ast-' . uniqid());
            $pdo->prepare(
                "INSERT INTO assets (id, assetCode, name, category, classroomId, `condition`, quantity, purchaseDate, purchasePrice, serialNumber, notes)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE name=VALUES(name), category=VALUES(category),
                   classroomId=VALUES(classroomId), `condition`=VALUES(`condition`),
                   quantity=VALUES(quantity), purchaseDate=VALUES(purchaseDate),
                   purchasePrice=VALUES(purchasePrice), serialNumber=VALUES(serialNumber), notes=VALUES(notes)"
            )->execute([
                $id, $code, $name, $data['category'] ?? 'General',
                $data['classroomId'] ?? null,
                $data['condition'] ?? 'GOOD',
                (int)($data['quantity'] ?? 1),
                $data['purchaseDate'] ?? null,
                $data['purchasePrice'] ?? null,
                $data['serialNumber'] ?? null,
                $data['notes'] ?? null,
            ]);
            logAuditEvent('SAVE', 'ASSET', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'submit_request') {
            $title       = trim((string)($data['title'] ?? ''));
            $description = trim((string)($data['description'] ?? ''));
            if (!$title || !$description) {
                http_response_code(400); echo json_encode(['error' => 'title and description required']); exit;
            }
            $id = 'mr-' . uniqid();
            $pdo->prepare(
                "INSERT INTO maintenance_requests (id, classroomId, assetId, title, description, priority, requestedBy, requestDate)
                 VALUES (?, ?, ?, ?, ?, ?, ?, CURDATE())"
            )->execute([
                $id, $data['classroomId'] ?? null, $data['assetId'] ?? null,
                $title, $description, $data['priority'] ?? 'MEDIUM', $user['id'],
            ]);
            logAuditEvent('SUBMIT', 'MAINTENANCE_REQUEST', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'update_request') {
            requireApiUser(['ADMIN','MAINTENANCE']);
            $id     = trim((string)($data['id'] ?? ''));
            $status = strtoupper(trim((string)($data['status'] ?? '')));
            if (!$id || !in_array($status, ['PENDING','IN_PROGRESS','COMPLETED','CANCELLED'], true)) {
                http_response_code(400); echo json_encode(['error' => 'id and valid status required']); exit;
            }
            $pdo->prepare(
                "UPDATE maintenance_requests
                 SET status=?, assignedTo=COALESCE(?, assignedTo),
                     completedDate = IF(?='COMPLETED', CURDATE(), completedDate),
                     completionNotes = COALESCE(?, completionNotes)
                 WHERE id=?"
            )->execute([
                $status,
                $data['assignedTo'] ?? null,
                $status,
                $data['completionNotes'] ?? null,
                $id,
            ]);
            echo json_encode(['success' => true]);
            exit;
        }

        if ($action === 'save_building') {
            requireApiUser(['ADMIN']);
            $name = trim((string)($data['name'] ?? ''));
            if (!$name) { http_response_code(400); echo json_encode(['error' => 'name required']); exit; }
            $id = trim((string)($data['id'] ?? '')) ?: ('bld-' . uniqid());
            $pdo->prepare(
                "INSERT INTO buildings (id, name, floors)
                 VALUES (?, ?, ?)
                 ON DUPLICATE KEY UPDATE name=VALUES(name), floors=VALUES(floors)"
            )->execute([$id, $name, (int)($data['floors'] ?? 1)]);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    // ── DELETE ────────────────────────────────────────────────────────────────
    if ($method === 'DELETE') {
        requireApiUser(['ADMIN','MAINTENANCE']);
        $resource = trim((string)($_GET['resource'] ?? ''));
        $id       = trim((string)($_GET['id'] ?? ''));
        if (!$id) { http_response_code(400); echo json_encode(['error' => 'id required']); exit; }
        if ($resource === 'asset') {
            $pdo->prepare("UPDATE assets SET isActive = 0 WHERE id = ?")->execute([$id]);
        } elseif ($resource === 'classroom') {
            $pdo->prepare("UPDATE classrooms SET isActive = 0 WHERE id = ?")->execute([$id]);
        }
        echo json_encode(['success' => true]);
        exit;
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
