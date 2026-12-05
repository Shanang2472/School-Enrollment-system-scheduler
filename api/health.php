<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','NURSE','ADVISER']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $resource  = trim((string)($_GET['resource'] ?? 'records'));
        $studentId = trim((string)($_GET['studentId'] ?? ''));
        $schoolYear= trim((string)($_GET['schoolYear'] ?? ''));
        $sectionId = trim((string)($_GET['sectionId'] ?? ''));

        if ($resource === 'profile') {
            if (!$studentId) { http_response_code(400); echo json_encode(['error' => 'studentId required']); exit; }
            $stmt = $pdo->prepare("SELECT * FROM student_health_profiles WHERE studentId = ?");
            $stmt->execute([$studentId]);
            echo json_encode($stmt->fetch() ?: null);
            exit;
        }

        if ($resource === 'sf8') {
            $sql = "SELECT sf.*, s.firstName, s.lastName, s.gender
                    FROM sf8_data sf JOIN students s ON s.id = sf.studentId
                    WHERE 1=1";
            $params = [];
            if ($schoolYear !== '') { $sql .= " AND sf.schoolYear = ?"; $params[] = $schoolYear; }
            if ($sectionId !== '')  { $sql .= " AND sf.sectionId = ?";  $params[] = $sectionId; }
            if ($studentId !== '')  { $sql .= " AND sf.studentId = ?";  $params[] = $studentId; }
            $sql .= " ORDER BY s.lastName, s.firstName";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // Health records
        $sql = "SELECT hr.*, s.firstName, s.lastName
                FROM health_records hr JOIN students s ON s.id = hr.studentId
                WHERE 1=1";
        $params = [];
        if ($studentId !== '') { $sql .= " AND hr.studentId = ?"; $params[] = $studentId; }
        if ($schoolYear !== '') { $sql .= " AND hr.schoolYear = ?"; $params[] = $schoolYear; }
        $sql .= " ORDER BY hr.recordDate DESC LIMIT 500";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        requireApiUser(['ADMIN','NURSE']);
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_profile') {
            $studentId = trim((string)($data['studentId'] ?? ''));
            if (!$studentId) { http_response_code(400); echo json_encode(['error' => 'studentId required']); exit; }
            $pdo->prepare(
                "INSERT INTO student_health_profiles (studentId, bloodType, allergies, medicalConditions, medications, vaccinationRecord, emergencyNotes)
                 VALUES (?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE bloodType=VALUES(bloodType), allergies=VALUES(allergies),
                   medicalConditions=VALUES(medicalConditions), medications=VALUES(medications),
                   vaccinationRecord=VALUES(vaccinationRecord), emergencyNotes=VALUES(emergencyNotes)"
            )->execute([
                $studentId,
                $data['bloodType'] ?? null, $data['allergies'] ?? null,
                $data['medicalConditions'] ?? null, $data['medications'] ?? null,
                $data['vaccinationRecord'] ?? null, $data['emergencyNotes'] ?? null,
            ]);
            logAuditEvent('SAVE', 'HEALTH_PROFILE', $studentId);
            echo json_encode(['success' => true]);
            exit;
        }

        if ($action === 'save_record') {
            $studentId  = trim((string)($data['studentId'] ?? ''));
            $schoolYear = trim((string)($data['schoolYear'] ?? ''));
            $recordDate = trim((string)($data['recordDate'] ?? ''));
            $recordType = strtoupper(trim((string)($data['recordType'] ?? 'CLINIC_VISIT')));
            if (!$studentId || !$schoolYear || !$recordDate) {
                http_response_code(400); echo json_encode(['error' => 'studentId, schoolYear, and recordDate required']); exit;
            }
            $id = trim((string)($data['id'] ?? '')) ?: ('hr-' . uniqid());
            // Compute BMI if height/weight provided
            $h = $data['heightCm'] ?? null;
            $w = $data['weightKg'] ?? null;
            $bmi = null;
            if ($h && $w && (float)$h > 0) {
                $hm = (float)$h / 100;
                $bmi = round((float)$w / ($hm * $hm), 2);
            }
            $pdo->prepare(
                "INSERT INTO health_records (id, studentId, schoolYear, recordDate, recordType, heightCm, weightKg, bmi, bmiStatus, complaint, diagnosis, treatment, referral, recordedBy)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE recordDate=VALUES(recordDate), heightCm=VALUES(heightCm),
                   weightKg=VALUES(weightKg), bmi=VALUES(bmi), bmiStatus=VALUES(bmiStatus),
                   complaint=VALUES(complaint), diagnosis=VALUES(diagnosis),
                   treatment=VALUES(treatment), referral=VALUES(referral)"
            )->execute([
                $id, $studentId, $schoolYear, $recordDate, $recordType,
                $h ?? null, $w ?? null, $bmi,
                $data['bmiStatus'] ?? null,
                $data['complaint'] ?? null, $data['diagnosis'] ?? null,
                $data['treatment'] ?? null, $data['referral'] ?? null,
                $user['id'],
            ]);
            logAuditEvent('SAVE', 'HEALTH_RECORD', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'save_sf8') {
            $rows = is_array($data['rows'] ?? null) ? $data['rows'] : [];
            $schoolYear = trim((string)($data['schoolYear'] ?? ''));
            $sectionId  = trim((string)($data['sectionId'] ?? ''));
            if (!$schoolYear || !$sectionId) {
                http_response_code(400); echo json_encode(['error' => 'schoolYear and sectionId required']); exit;
            }
            $pdo->beginTransaction();
            $stmt = $pdo->prepare(
                "INSERT INTO sf8_data (id, schoolYear, gradeLevel, sectionId, studentId, heightCm, weightKg, bmi, bmiStatus, nutritionalStatus, vision, hearing, dentalCaries, remarks, recordedBy)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE heightCm=VALUES(heightCm), weightKg=VALUES(weightKg),
                   bmi=VALUES(bmi), bmiStatus=VALUES(bmiStatus), nutritionalStatus=VALUES(nutritionalStatus),
                   vision=VALUES(vision), hearing=VALUES(hearing), dentalCaries=VALUES(dentalCaries),
                   remarks=VALUES(remarks), recordedBy=VALUES(recordedBy)"
            );
            foreach ($rows as $row) {
                $sid = trim((string)($row['studentId'] ?? ''));
                if (!$sid) continue;
                $h = $row['heightCm'] ?? null;
                $w = $row['weightKg'] ?? null;
                $bmi = null;
                if ($h && $w && (float)$h > 0) {
                    $hm = (float)$h / 100;
                    $bmi = round((float)$w / ($hm * $hm), 2);
                }
                $id = 'sf8-' . substr(md5($schoolYear . $sectionId . $sid), 0, 20);
                $stmt->execute([
                    $id, $schoolYear, $row['gradeLevel'] ?? '', $sectionId, $sid,
                    $h, $w, $bmi, $row['bmiStatus'] ?? null,
                    $row['nutritionalStatus'] ?? null, $row['vision'] ?? null,
                    $row['hearing'] ?? null, $row['dentalCaries'] ?? null,
                    $row['remarks'] ?? null, $user['id'],
                ]);
            }
            $pdo->commit();
            logAuditEvent('SAVE_SF8', 'HEALTH', $sectionId);
            echo json_encode(['success' => true, 'count' => count($rows)]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
