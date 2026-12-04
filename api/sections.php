<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET') {
    requireApiUser(['ADMIN', 'ADVISER', 'PRINCIPAL']);
} else {
    requireApiUser(['ADMIN', 'PRINCIPAL']);
}

switch ($method) {
    case 'GET':
        getSections();
        break;
    case 'POST':
        createSection();
        break;
    case 'PUT':
        updateSection();
        break;
    case 'DELETE':
        deleteSection();
        break;
    default:
        http_response_code(405);
        echo json_encode(['error' => 'Method not allowed']);
        break;
}

function getSections() {
    global $pdo;

    $schoolYear = $_GET['schoolYear'] ?? null;
    
    if ($schoolYear) {
        $stmt = $pdo->prepare("SELECT * FROM sections WHERE schoolYear = ? ORDER BY gradeLevel, name");
        $stmt->execute([$schoolYear]);
    } else {
        $stmt = $pdo->query("SELECT * FROM sections ORDER BY gradeLevel, name");
    }
    
    $sections = $stmt->fetchAll(PDO::FETCH_ASSOC);

    echo json_encode($sections);
}

function createSection() {
    global $pdo;

    $data = json_decode(file_get_contents('php://input'), true);

    // Validate required fields
    $required = ['name', 'gradeLevel', 'capacity', 'schoolYear'];
    foreach ($required as $field) {
        if (!isset($data[$field])) {
            http_response_code(400);
            echo json_encode(['error' => "Missing required field: $field"]);
            return;
        }
    }

    $id = !empty($data['id']) ? $data['id'] : uniqid('s');

    $stmt = $pdo->prepare("INSERT INTO sections (id, name, gradeLevel, schoolYear, capacity, adviserId, room, shift) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name=VALUES(name), gradeLevel=VALUES(gradeLevel), schoolYear=VALUES(schoolYear), capacity=VALUES(capacity), adviserId=VALUES(adviserId), room=VALUES(room), shift=VALUES(shift)");
    $stmt->execute([
        $id,
        $data['name'],
        $data['gradeLevel'],
        $data['schoolYear'],
        $data['capacity'],
        $data['adviserId'] ?? null,
        $data['room'] ?? null,
        $data['shift'] ?? 'AM'
    ]);

    logAuditEvent('CREATE_OR_UPDATE', 'SECTION', $id);
    echo json_encode(['success' => true, 'id' => $id]);
}

function updateSection() {
    global $pdo;

    $data = json_decode(file_get_contents('php://input'), true);

    if (!isset($data['id'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Section ID required']);
        return;
    }

    $stmt = $pdo->prepare("INSERT INTO sections (id, name, gradeLevel, schoolYear, capacity, adviserId, room, shift) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE name=VALUES(name), gradeLevel=VALUES(gradeLevel), schoolYear=VALUES(schoolYear), capacity=VALUES(capacity), adviserId=VALUES(adviserId), room=VALUES(room), shift=VALUES(shift)");
    $stmt->execute([
        $data['id'],
        $data['name'],
        $data['gradeLevel'],
        $data['schoolYear'],
        $data['capacity'],
        $data['adviserId'] ?? null,
        $data['room'] ?? null,
        $data['shift'] ?? 'AM'
    ]);

    logAuditEvent('UPDATE', 'SECTION', $data['id']);
    echo json_encode(['success' => true]);
}

function deleteSection() {
    global $pdo;

    $id = $_GET['id'] ?? '';

    if (!$id) {
        http_response_code(400);
        echo json_encode(['error' => 'Section ID required']);
        return;
    }

    $stmt = $pdo->prepare("DELETE FROM sections WHERE id=?");
    $stmt->execute([$id]);

    logAuditEvent('DELETE', 'SECTION', $id);
    echo json_encode(['success' => true]);
}
?>
