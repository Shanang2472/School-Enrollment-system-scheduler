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
    if (!$timeStr) return null;
    
    // If already in HH:mm:ss format, return as is
    if (preg_match('/^\d{2}:\d{2}:\d{2}$/', $timeStr)) {
        return $timeStr;
    }
    
    $time = strtotime($timeStr);
    return $time ? date("H:i:s", $time) : null;
}

function timeToSeconds($time) {
    $parts = explode(':', (string)$time);
    if (count($parts) < 2) return null;
    return ((int)$parts[0] * 3600) + ((int)$parts[1] * 60) + (int)($parts[2] ?? 0);
}

function normalizedDays($days) {
    if (is_string($days)) {
        $days = json_decode($days, true) ?: [];
    }
    return is_array($days) && count($days) ? $days : ['M', 'T', 'W', 'Th', 'F'];
}

function getSectionRoom($sectionId) {
    global $pdo;
    $stmt = $pdo->prepare("SELECT room FROM sections WHERE id = ?");
    $stmt->execute([$sectionId]);
    $room = trim((string)$stmt->fetchColumn());
    return strtoupper($room) === 'TBD' ? '' : $room;
}

function findSubjectId($subjectName, $sectionId) {
    global $pdo;
    $stmt = $pdo->prepare(
        "SELECT sub.id
         FROM subjects sub
         JOIN sections sec ON sec.id = ? AND sec.gradeLevel = sub.gradeLevel
         WHERE sub.isActive = 1
           AND (LOWER(sub.name) = LOWER(?) OR UPPER(sub.code) = UPPER(?))
         ORDER BY (LOWER(sub.name) = LOWER(?)) DESC
         LIMIT 1"
    );
    $stmt->execute([$sectionId, $subjectName, $subjectName, $subjectName]);
    return $stmt->fetchColumn() ?: null;
}

function assertNoScheduleConflict($candidate, $ignoreId, $pendingSchedules = []) {
    global $pdo;

    $start = timeToSeconds($candidate['startTime']);
    $end = timeToSeconds($candidate['endTime']);
    if ($start === null || $end === null || $start >= $end) {
        throw new RuntimeException('Schedule start and end times are invalid', 400);
    }

    $room = getSectionRoom($candidate['sectionId']);

    $stmt = $pdo->prepare(
        "SELECT s.id, s.sectionId, s.teacherId, s.subject, s.startTime, s.endTime, s.days, sec.room
         FROM schedules s LEFT JOIN sections sec ON sec.id = s.sectionId
         WHERE s.schoolYear = ?"
    );
    $stmt->execute([$candidate['schoolYear']]);
    $existingSchedules = $stmt->fetchAll(PDO::FETCH_ASSOC);
    $existingSchedules = array_merge($existingSchedules, $pendingSchedules);

    foreach ($existingSchedules as $other) {
        if ((string)$other['id'] === (string)$ignoreId) continue;
        if ($other['sectionId'] === $candidate['sectionId'] && $other['schoolYear'] === $candidate['schoolYear']) {
            $sameSection = true;
        } else {
            $sameSection = false;
        }

        $otherStart = timeToSeconds($other['startTime']);
        $otherEnd = timeToSeconds($other['endTime']);
        if ($otherStart === null || $otherEnd === null || $start >= $otherEnd || $otherStart >= $end) continue;

        $otherDays = normalizedDays($other['days']);
        $sharedDays = array_intersect(normalizedDays($candidate['days']), $otherDays);
        if (!$sharedDays) continue;

        if (!empty($candidate['teacherId']) && $candidate['teacherId'] === $other['teacherId']) {
            throw new RuntimeException(
                'Teacher schedule conflicts with ' . ($other['subject'] ?: 'another class') . ' in the same time period',
                409
            );
        }

        $otherRoom = trim((string)($other['room'] ?? ''));
        if ($otherRoom === '') $otherRoom = getSectionRoom($other['sectionId']);
        if (strtoupper($otherRoom) === 'TBD') $otherRoom = '';
        if ($room !== '' && strcasecmp($room, $otherRoom) === 0) {
            throw new RuntimeException('Room ' . $room . ' is already assigned during the same time period', 409);
        }

        if ($sameSection) {
            throw new RuntimeException('Section already has a class during the same time period', 409);
        }
    }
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
        $stmt = $pdo->prepare("INSERT INTO schedules (id, sectionId, subject, subjectId, teacherId, schoolYear, startTime, endTime, days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE sectionId=VALUES(sectionId), subject=VALUES(subject), subjectId=VALUES(subjectId), teacherId=VALUES(teacherId), schoolYear=VALUES(schoolYear), startTime=VALUES(startTime), endTime=VALUES(endTime), days=VALUES(days)");
        $pendingSchedules = [];
        
        foreach ($items as $item) {
            $id = $item['id'] ?? uniqid('sch');
            $teacherId = $item['teacherId'] ?: null; // Use null for breaks/recess
            $days = json_encode($item['days'] ?? ['M', 'T', 'W', 'Th', 'F']);
            $startTime = formatTimeForDB($item['startTime']);
            $endTime = formatTimeForDB($item['endTime']);
            $schoolYear = $item['schoolYear'] ?? '2024-2025';
            $subjectId = findSubjectId($item['subject'], $item['sectionId']);
            $normalized = [
                'id' => $id,
                'sectionId' => $item['sectionId'],
                'teacherId' => $teacherId,
                'subject' => $item['subject'],
                'subjectId' => $subjectId,
                'schoolYear' => $schoolYear,
                'startTime' => $startTime,
                'endTime' => $endTime,
                'days' => normalizedDays($item['days'] ?? null),
            ];
            assertNoScheduleConflict($normalized, $id, $pendingSchedules);

            $stmt->execute([
                $id,
                $item['sectionId'],
                $item['subject'],
                $subjectId,
                $teacherId,
                $schoolYear,
                $startTime,
                $endTime,
                $days
            ]);
            $results[] = $id;
            $pendingSchedules[] = array_merge($normalized, ['room' => getSectionRoom($item['sectionId'])]);
        }
        $pdo->commit();
        logAuditEvent('CREATE', 'SCHEDULE', null, ['count' => count($items)]);
        echo json_encode(['success' => true, 'ids' => $results]);
    } catch (Exception $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        http_response_code($e->getCode() === 409 ? 409 : ($e->getCode() === 400 ? 400 : 500));
        echo json_encode(['error' => $e->getCode() >= 400 && $e->getCode() < 500 ? $e->getMessage() : 'Failed to save schedules']);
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
        $stmt = $pdo->prepare("INSERT INTO schedules (id, sectionId, subject, subjectId, teacherId, schoolYear, startTime, endTime, days) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON DUPLICATE KEY UPDATE sectionId=VALUES(sectionId), subject=VALUES(subject), subjectId=VALUES(subjectId), teacherId=VALUES(teacherId), schoolYear=VALUES(schoolYear), startTime=VALUES(startTime), endTime=VALUES(endTime), days=VALUES(days)");
        $pendingSchedules = [];
        
        foreach ($items as $item) {
            if (!isset($item['id'])) continue;
            
            $teacherId = $item['teacherId'] ?: null;
            $days = json_encode($item['days'] ?? ['M', 'T', 'W', 'Th', 'F']);
            $startTime = formatTimeForDB($item['startTime']);
            $endTime = formatTimeForDB($item['endTime']);
            $schoolYear = $item['schoolYear'] ?? '2024-2025';
            $subjectId = findSubjectId($item['subject'], $item['sectionId']);
            $normalized = [
                'id' => $item['id'],
                'sectionId' => $item['sectionId'],
                'teacherId' => $teacherId,
                'subject' => $item['subject'],
                'subjectId' => $subjectId,
                'schoolYear' => $schoolYear,
                'startTime' => $startTime,
                'endTime' => $endTime,
                'days' => normalizedDays($item['days'] ?? null),
            ];
            assertNoScheduleConflict($normalized, $item['id'], $pendingSchedules);

            $stmt->execute([
                $item['id'],
                $item['sectionId'],
                $item['subject'],
                $subjectId,
                $teacherId,
                $schoolYear,
                $startTime,
                $endTime,
                $days
            ]);
            $pendingSchedules[] = array_merge($normalized, ['room' => getSectionRoom($item['sectionId'])]);
        }
        $pdo->commit();
        logAuditEvent('UPDATE', 'SCHEDULE', null, ['count' => count($items)]);
        echo json_encode(['success' => true]);
    } catch (Exception $e) {
        if ($pdo->inTransaction()) $pdo->rollBack();
        http_response_code($e->getCode() === 409 ? 409 : ($e->getCode() === 400 ? 400 : 500));
        echo json_encode(['error' => $e->getCode() >= 400 && $e->getCode() < 500 ? $e->getMessage() : 'Failed to update schedules']);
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

    logAuditEvent('DELETE', 'SCHEDULE', $id ?: $sectionId);
    echo json_encode(['success' => true]);
}
?>
