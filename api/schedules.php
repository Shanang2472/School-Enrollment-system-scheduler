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

$method = $_SERVER['REQUEST_METHOD'];

switch ($method) {
    case 'GET':
        getSchedules();
        break;
    case 'POST':
        createSchedules(); // Changed to plural
        break;
    case 'PUT':
        updateSchedules(); // Changed to plural
        break;
    case 'DELETE':
        deleteSchedule();
        break;
    default:
        http_response_code(405);
        echo json_encode(['error' => 'Method not allowed']);
        break;
}

function formatTimeForDB($timeStr) {
    if (!$timeStr) return "00:00:00";
    
    // If already in HH:mm:ss format, return as is
    if (preg_match('/^\d{2}:\d{2}:\d{2}$/', $timeStr)) {
        return $timeStr;
    }
    
    $time = strtotime($timeStr);
    return $time ? date("H:i:s", $time) : "00:00:00";
}

function getSchedules() {
    global $pdo;

    $schoolYear = $_GET['schoolYear'] ?? null;

    if ($schoolYear) {
        $stmt = $pdo->prepare("SELECT * FROM schedules WHERE schoolYear = ? ORDER BY sectionId, startTime");
        $stmt->execute([$schoolYear]);
    } else {
        $stmt = $pdo->query("SELECT * FROM schedules ORDER BY sectionId, startTime");
    }
    
    $schedules = $stmt->fetchAll(PDO::FETCH_ASSOC);

    // Decode days from JSON string to array
    foreach ($schedules as &$schedule) {
        $schedule['days'] = json_decode($schedule['days'] ?? '[]', true);
    }

    echo json_encode($schedules);
}

function createSchedules() {
    global $pdo;

    $data = json_decode(file_get_contents('php://input'), true);

    if (empty($data)) {
        http_response_code(400);
        echo json_encode(['error' => 'No data provided']);
        return;
    }

    // Wrap single object in array if needed
    $items = isset($data[0]) ? $data : [$data];
    $results = [];

    try {
        $pdo->beginTransaction();
        $stmt = $pdo->prepare("INSERT INTO schedules (id, sectionId, subject, teacherId, schoolYear, startTime, endTime, days) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE sectionId=VALUES(sectionId), subject=VALUES(subject), teacherId=VALUES(teacherId), schoolYear=VALUES(schoolYear), startTime=VALUES(startTime), endTime=VALUES(endTime), days=VALUES(days)");
        
        foreach ($items as $item) {
            $id = $item['id'] ?? uniqid('sch');
            $teacherId = $item['teacherId'] ?: null; // Use null for breaks/recess
            $days = json_encode($item['days'] ?? ['M', 'T', 'W', 'Th', 'F']);
            $startTime = formatTimeForDB($item['startTime']);
            $endTime = formatTimeForDB($item['endTime']);
            $schoolYear = $item['schoolYear'] ?? '2024-2025';

            $stmt->execute([
                $id,
                $item['sectionId'],
                $item['subject'],
                $teacherId,
                $schoolYear,
                $startTime,
                $endTime,
                $days
            ]);
            $results[] = $id;
        }
        $pdo->commit();
        echo json_encode(['success' => true, 'ids' => $results]);
    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
}

function updateSchedules() {
    global $pdo;

    $data = json_decode(file_get_contents('php://input'), true);

    if (empty($data)) {
        http_response_code(400);
        echo json_encode(['error' => 'No data provided']);
        return;
    }

    $items = isset($data[0]) ? $data : [$data];

    try {
        $pdo->beginTransaction();
        $stmt = $pdo->prepare("INSERT INTO schedules (id, sectionId, subject, teacherId, schoolYear, startTime, endTime, days) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE sectionId=VALUES(sectionId), subject=VALUES(subject), teacherId=VALUES(teacherId), schoolYear=VALUES(schoolYear), startTime=VALUES(startTime), endTime=VALUES(endTime), days=VALUES(days)");
        
        foreach ($items as $item) {
            if (!isset($item['id'])) continue;
            
            $teacherId = $item['teacherId'] ?: null;
            $days = json_encode($item['days'] ?? ['M', 'T', 'W', 'Th', 'F']);
            $startTime = formatTimeForDB($item['startTime']);
            $endTime = formatTimeForDB($item['endTime']);
            $schoolYear = $item['schoolYear'] ?? '2024-2025';

            $stmt->execute([
                $item['id'],
                $item['sectionId'],
                $item['subject'],
                $teacherId,
                $schoolYear,
                $startTime,
                $endTime,
                $days
            ]);
        }
        $pdo->commit();
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode(['error' => $e->getMessage()]);
    }
}

function deleteSchedule() {
    global $pdo;

    $id = $_GET['id'] ?? '';
    $sectionId = $_GET['sectionId'] ?? '';

    if ($id) {
        $stmt = $pdo->prepare("DELETE FROM schedules WHERE id=?");
        $stmt->execute([$id]);
    } else if ($sectionId) {
        $stmt = $pdo->prepare("DELETE FROM schedules WHERE sectionId=?");
        $stmt->execute([$sectionId]);
    } else {
        http_response_code(400);
        echo json_encode(['error' => 'Schedule ID or Section ID required']);
        return;
    }

    echo json_encode(['success' => true]);
}
?>
