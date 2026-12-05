<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','HR']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $resource    = trim((string)($_GET['resource'] ?? 'profiles'));
        $personnelId = trim((string)($_GET['personnelId'] ?? ''));

        if ($resource === 'leaves') {
            $status = trim((string)($_GET['status'] ?? ''));
            $sql = "SELECT lr.*, t.name AS personnelName
                    FROM leave_records lr
                    LEFT JOIN teachers t ON t.id = lr.personnelId
                    WHERE 1=1";
            $params = [];
            if ($personnelId !== '') { $sql .= " AND lr.personnelId = ?"; $params[] = $personnelId; }
            if ($status !== '')      { $sql .= " AND lr.status = ?";      $params[] = $status; }
            $sql .= " ORDER BY lr.startDate DESC LIMIT 300";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // Profiles — joined with teachers for base info
        $sql = "SELECT pp.*, t.name, t.firstName, t.lastName, t.gender, t.position AS teacherPosition,
                       t.status AS appointmentStatus, t.employeeId
                FROM personnel_profiles pp
                LEFT JOIN teachers t ON t.id = pp.id
                WHERE pp.isActive = 1";
        $params = [];
        if ($personnelId !== '') { $sql .= " AND pp.id = ?"; $params[] = $personnelId; }
        $sql .= " ORDER BY t.name";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_profile') {
            $id = trim((string)($data['id'] ?? ''));
            if (!$id) { http_response_code(400); echo json_encode(['error' => 'Personnel id required']); exit; }
            $pdo->prepare(
                "INSERT INTO personnel_profiles (id, employeeNo, position, department, appointmentType,
                   employmentStart, employmentEnd, tinNumber, gsisSSSNumber, pagibigNumber, philhealthNumber,
                   salaryGrade, monthlySalary, educationalAttainment, trainingHistory)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE position=VALUES(position), department=VALUES(department),
                   appointmentType=VALUES(appointmentType), employmentStart=VALUES(employmentStart),
                   employmentEnd=VALUES(employmentEnd), tinNumber=VALUES(tinNumber),
                   gsisSSSNumber=VALUES(gsisSSSNumber), pagibigNumber=VALUES(pagibigNumber),
                   philhealthNumber=VALUES(philhealthNumber), salaryGrade=VALUES(salaryGrade),
                   monthlySalary=VALUES(monthlySalary), educationalAttainment=VALUES(educationalAttainment),
                   trainingHistory=VALUES(trainingHistory)"
            )->execute([
                $id, $data['employeeNo'] ?? null, $data['position'] ?? '',
                $data['department'] ?? null, $data['appointmentType'] ?? 'PERMANENT',
                $data['employmentStart'] ?? null, $data['employmentEnd'] ?? null,
                $data['tinNumber'] ?? null, $data['gsisSSSNumber'] ?? null,
                $data['pagibigNumber'] ?? null, $data['philhealthNumber'] ?? null,
                $data['salaryGrade'] ?? null, $data['monthlySalary'] ?? null,
                $data['educationalAttainment'] ?? null, $data['trainingHistory'] ?? null,
            ]);
            logAuditEvent('SAVE', 'PERSONNEL_PROFILE', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'submit_leave') {
            $personnelId = trim((string)($data['personnelId'] ?? ''));
            $leaveType   = strtoupper(trim((string)($data['leaveType'] ?? '')));
            $startDate   = trim((string)($data['startDate'] ?? ''));
            $endDate     = trim((string)($data['endDate'] ?? ''));
            if (!$personnelId || !$leaveType || !$startDate || !$endDate) {
                http_response_code(400); echo json_encode(['error' => 'personnelId, leaveType, startDate, endDate required']); exit;
            }
            $days = max(0, (int)(
                (new DateTime($endDate))->diff(new DateTime($startDate))->days + 1
            ));
            $id = 'lr-' . uniqid();
            $pdo->prepare(
                "INSERT INTO leave_records (id, personnelId, leaveType, startDate, endDate, daysCount, status, reason)
                 VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)"
            )->execute([$id, $personnelId, $leaveType, $startDate, $endDate, $days, $data['reason'] ?? null]);
            logAuditEvent('SUBMIT_LEAVE', 'LEAVE_RECORD', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'update_leave_status') {
            requireApiUser(['ADMIN','PRINCIPAL']);
            $id     = trim((string)($data['id'] ?? ''));
            $status = strtoupper(trim((string)($data['status'] ?? '')));
            if (!$id || !in_array($status, ['PENDING','APPROVED','DENIED','CANCELLED'], true)) {
                http_response_code(400); echo json_encode(['error' => 'id and valid status required']); exit;
            }
            $pdo->prepare(
                "UPDATE leave_records SET status=?, approvedBy=IF(?='APPROVED',?,approvedBy) WHERE id=?"
            )->execute([$status, $status, $user['id'], $id]);
            echo json_encode(['success' => true]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
