<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
requireApiUser(['ADMIN', 'ADVISER', 'PRINCIPAL']);

function ensureSF2Tables($pdo) {
    static $ready = false;
    if ($ready) return;
    $ready = true;
    $exists = $pdo->query("SHOW TABLES LIKE 'sf2_attendance_records'")->fetch();
    if (!$exists) {
        $pdo->exec(
            "CREATE TABLE IF NOT EXISTS `sf2_attendance_records` (
                `id` VARCHAR(100) NOT NULL PRIMARY KEY,
                `schoolYear` VARCHAR(32) NOT NULL,
                `sectionId` VARCHAR(100) NOT NULL,
                `monthKey` VARCHAR(16) NOT NULL,
                `studentId` VARCHAR(100) NOT NULL,
                `dailyCodes` LONGTEXT NULL,
                `remarks` VARCHAR(255) NULL,
                `updatedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uniq_sf2_row` (`schoolYear`, `sectionId`, `monthKey`, `studentId`),
                INDEX `idx_sf2_sec_month` (`schoolYear`, `sectionId`, `monthKey`),
                INDEX `idx_sf2_student` (`studentId`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
        );
        $pdo->exec(
            "CREATE TABLE IF NOT EXISTS `sf2_month_configs` (
                `id` VARCHAR(100) NOT NULL PRIMARY KEY,
                `schoolYear` VARCHAR(32) NOT NULL,
                `sectionId` VARCHAR(100) NOT NULL,
                `monthKey` VARCHAR(16) NOT NULL,
                `schoolDays` LONGTEXT NULL,
                `overrides` LONGTEXT NULL,
                `updatedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY `uniq_sf2_cfg` (`schoolYear`, `sectionId`, `monthKey`)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
        );
    }
}

try {
    ensureSF2Tables($pdo);

    if ($method === 'GET') {
        $action = trim((string)($_GET['action'] ?? ''));
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $monthKey = trim((string)($_GET['monthKey'] ?? ''));

        if ($action === 'summary') {
            $sql = "SELECT r.*, c.schoolDays
                    FROM `sf2_attendance_records` r
                    LEFT JOIN `sf2_month_configs` c
                      ON c.schoolYear = r.schoolYear
                     AND c.sectionId = r.sectionId
                     AND c.monthKey = r.monthKey
                    WHERE 1=1";
            $params = [];
            if ($schoolYear !== '') {
                $sql .= " AND r.schoolYear = ?";
                $params[] = $schoolYear;
            }
            if ($monthKey !== '') {
                $sql .= " AND r.monthKey = ?";
                $params[] = $monthKey;
            }
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
            foreach ($rows as &$row) {
                $row['dailyCodes'] = $row['dailyCodes'] ? json_decode($row['dailyCodes'], true) : [];
                $row['schoolDays'] = $row['schoolDays'] ? json_decode($row['schoolDays'], true) : null;
            }
            echo json_encode($rows);
            exit;
        }

        $sectionId = trim((string)($_GET['sectionId'] ?? ''));
        if ($schoolYear === '' || $monthKey === '') {
            http_response_code(400);
            echo json_encode(['error' => 'schoolYear and monthKey are required']);
            exit;
        }

        $recSql = "SELECT * FROM `sf2_attendance_records` WHERE schoolYear = ? AND monthKey = ?";
        $recParams = [$schoolYear, $monthKey];
        if ($sectionId !== '') {
            $recSql .= " AND sectionId = ?";
            $recParams[] = $sectionId;
        }
        $recStmt = $pdo->prepare($recSql);
        $recStmt->execute($recParams);
        $records = $recStmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($records as &$rec) {
            $rec['dailyCodes'] = $rec['dailyCodes'] ? json_decode($rec['dailyCodes'], true) : [];
        }

        $config = null;
        if ($sectionId !== '') {
            $cfgStmt = $pdo->prepare(
                "SELECT * FROM `sf2_month_configs` WHERE schoolYear = ? AND sectionId = ? AND monthKey = ?"
            );
            $cfgStmt->execute([$schoolYear, $sectionId, $monthKey]);
            $cfg = $cfgStmt->fetch(PDO::FETCH_ASSOC);
            if ($cfg) {
                $cfg['schoolDays'] = $cfg['schoolDays'] ? json_decode($cfg['schoolDays'], true) : null;
                $cfg['overrides'] = $cfg['overrides'] ? json_decode($cfg['overrides'], true) : null;
                $config = $cfg;
            }
        }

        echo json_encode([
            'records' => $records,
            'config' => $config,
        ]);
        exit;
    }

    if ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        $sectionId = trim((string)($data['sectionId'] ?? ''));
        $monthKey = trim((string)($data['monthKey'] ?? ''));

        if ($schoolYear === '' || $sectionId === '' || $monthKey === '') {
            http_response_code(400);
            echo json_encode(['error' => 'schoolYear, sectionId, and monthKey are required']);
            exit;
        }

        $records = is_array($data['records'] ?? null) ? $data['records'] : [];
        $schoolDays = $data['schoolDays'] ?? null;
        $overrides = $data['overrides'] ?? null;

        $pdo->beginTransaction();
        try {
            if ($schoolDays !== null || $overrides !== null) {
                $cfgId = md5($schoolYear . '|' . $sectionId . '|' . $monthKey);
                $cfgStmt = $pdo->prepare(
                    "INSERT INTO `sf2_month_configs` (id, schoolYear, sectionId, monthKey, schoolDays, overrides)
                     VALUES (?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                       schoolDays = COALESCE(VALUES(schoolDays), schoolDays),
                       overrides = COALESCE(VALUES(overrides), overrides)"
                );
                $cfgStmt->execute([
                    $cfgId,
                    $schoolYear,
                    $sectionId,
                    $monthKey,
                    $schoolDays !== null ? json_encode($schoolDays) : null,
                    $overrides !== null ? json_encode($overrides) : null,
                ]);
            }

            if (!empty($records)) {
                $stmt = $pdo->prepare(
                    "INSERT INTO `sf2_attendance_records`
                     (id, schoolYear, sectionId, monthKey, studentId, dailyCodes, remarks)
                     VALUES (?, ?, ?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                       dailyCodes = VALUES(dailyCodes),
                       remarks = VALUES(remarks)"
                );
                $remarkSyncStmt = $pdo->prepare("UPDATE `students` SET `sf1Remarks` = ? WHERE `id` = ?");

                foreach ($records as $item) {
                    $studentId = trim((string)($item['studentId'] ?? ''));
                    if ($studentId === '') continue;
                    $rowId = md5($schoolYear . '|' . $sectionId . '|' . $monthKey . '|' . $studentId);
                    $dailyCodes = is_array($item['dailyCodes'] ?? null) ? $item['dailyCodes'] : [];
                    $remarks = isset($item['remarks']) && trim((string)$item['remarks']) !== ''
                        ? trim((string)$item['remarks'])
                        : null;

                    $stmt->execute([
                        $rowId,
                        $schoolYear,
                        $sectionId,
                        $monthKey,
                        $studentId,
                        json_encode($dailyCodes),
                        $remarks,
                    ]);

                    if (!empty($item['syncToStudent']) && $remarks !== null) {
                        $remarkSyncStmt->execute([$remarks, $studentId]);
                    }
                }
            }

            $pdo->commit();
            logAuditEvent('SAVE_SF2_ATTENDANCE', 'SF2', $sectionId . ':' . $monthKey);
            echo json_encode(['success' => true, 'savedCount' => count($records)]);
            exit;
        } catch (Throwable $txErr) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $txErr;
        }
    }

    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'SF2 server error: ' . $e->getMessage()]);
}
