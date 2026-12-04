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
        getTeachers();
        break;
    case 'POST':
        createTeacher();
        break;
    case 'PUT':
        updateTeacher();
        break;
    case 'DELETE':
        deleteTeacher();
        break;
    default:
        http_response_code(405);
        echo json_encode(['error' => 'Method not allowed']);
        break;
}

function getTeachers() {
    global $pdo;

    $stmt = $pdo->query("SELECT * FROM teachers ORDER BY name");
    $teachers = $stmt->fetchAll(PDO::FETCH_ASSOC);

    // Decode JSON fields
    foreach ($teachers as &$teacher) {
        $teacher['specialization'] = json_decode($teacher['specialization'] ?? '[]', true) ?? [];
        $teacher['availability'] = json_decode($teacher['availability'] ?? '[]', true) ?? [];
    }

    echo json_encode($teachers);
}

function createTeacher() {
    global $pdo;

    $data = json_decode(file_get_contents('php://input'), true);

    // Validate required fields
    $required = ['employeeId', 'name', 'gender', 'position', 'status'];
    foreach ($required as $field) {
        if (!isset($data[$field])) {
            http_response_code(400);
            echo json_encode(['error' => "Missing required field: $field"]);
            return;
        }
    }

    $id = uniqid('t');

    $stmt = $pdo->prepare("INSERT INTO teachers (id, employeeId, name, firstName, middleName, lastName, gender, fundSource, position, natureOfAppointment, status, isAdviserEligible, specialization, degree, baccalaureate, major, minor, postGraduate, learningAreas, others, yearsInService, dateOfAppointment, dateOfBirth) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $stmt->execute([
        $id,
        $data['employeeId'],
        $data['name'],
        $data['firstName'] ?? null,
        $data['middleName'] ?? null,
        $data['lastName'] ?? null,
        $data['gender'],
        $data['fundSource'] ?? null,
        $data['position'],
        $data['natureOfAppointment'] ?? null,
        $data['status'],
        $data['isAdviserEligible'] ?? true,
        json_encode($data['specialization'] ?? []),
        $data['degree'] ?? null,
        $data['baccalaureate'] ?? null,
        $data['major'] ?? null,
        $data['minor'] ?? null,
        $data['postGraduate'] ?? null,
        $data['learningAreas'] ?? null,
        $data['others'] ?? null,
        $data['yearsInService'] ?? 0,
        $data['dateOfAppointment'] ?? null,
        $data['dateOfBirth'] ?? null
    ]);

    logAuditEvent('CREATE', 'TEACHER', $id, ['employeeId' => $data['employeeId']]);
    echo json_encode(['success' => true, 'id' => $id]);
}

function updateTeacher() {
    global $pdo;

    $data = json_decode(file_get_contents('php://input'), true);

    if (!isset($data['id'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Teacher ID required']);
        return;
    }

    $stmt = $pdo->prepare("UPDATE teachers SET employeeId=?, name=?, firstName=?, middleName=?, lastName=?, gender=?, fundSource=?, position=?, natureOfAppointment=?, status=?, isAdviserEligible=?, specialization=?, degree=?, baccalaureate=?, major=?, minor=?, postGraduate=?, learningAreas=?, others=?, yearsInService=?, availability=?, dateOfAppointment=?, dateOfBirth=? WHERE id=?");
    $stmt->execute([
        $data['employeeId'],
        $data['name'],
        $data['firstName'] ?? null,
        $data['middleName'] ?? null,
        $data['lastName'] ?? null,
        $data['gender'],
        $data['fundSource'] ?? null,
        $data['position'],
        $data['natureOfAppointment'] ?? null,
        $data['status'],
        $data['isAdviserEligible'] ?? true,
        json_encode($data['specialization'] ?? []),
        $data['degree'] ?? null,
        $data['baccalaureate'] ?? null,
        $data['major'] ?? null,
        $data['minor'] ?? null,
        $data['postGraduate'] ?? null,
        $data['learningAreas'] ?? null,
        $data['others'] ?? null,
        $data['yearsInService'] ?? 0,
        json_encode($data['availability'] ?? []),
        $data['dateOfAppointment'] ?? null,
        $data['dateOfBirth'] ?? null,
        $data['id']
    ]);

    logAuditEvent('UPDATE', 'TEACHER', $data['id']);
    echo json_encode(['success' => true]);
}

function deleteTeacher() {
    global $pdo;

    $id = $_GET['id'] ?? '';

    if (!$id) {
        http_response_code(400);
        echo json_encode(['error' => 'Teacher ID required']);
        return;
    }

    $stmt = $pdo->prepare("DELETE FROM teachers WHERE id=?");
    $stmt->execute([$id]);

    logAuditEvent('DELETE', 'TEACHER', $id);
    echo json_encode(['success' => true]);
}
?>
