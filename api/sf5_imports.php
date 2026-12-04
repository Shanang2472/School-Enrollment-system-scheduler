<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET') {
    requireApiUser(['ADMIN', 'ADVISER', 'PRINCIPAL']);
} else {
    requireApiUser(['ADMIN', 'PRINCIPAL']);
}

try {
    if ($method === 'GET') {
        if (isset($_GET['schoolYear'])) {
            $stmt = $pdo->prepare("SELECT id, filename, gradeLevel, section, schoolYear, importDate FROM sf5_imports WHERE schoolYear = ?");
            $stmt->execute([$_GET['schoolYear']]);
        } else {
            $stmt = $pdo->query("SELECT id, filename, gradeLevel, section, schoolYear, importDate FROM sf5_imports");
        }
        
        $imports = $stmt->fetchAll();
        
        // If specific ID requested, return full data including the 'data' field
        if (isset($_GET['id'])) {
            $stmt = $pdo->prepare("SELECT * FROM sf5_imports WHERE id = ?");
            $stmt->execute([$_GET['id']]);
            echo json_encode($stmt->fetch());
        } else {
            echo json_encode($imports);
        }
    } 
    elseif ($method === 'POST') {
        $data = json_decode(file_get_contents('php://input'), true);
        
        if (isset($data[0])) { // Batch insert
            $stmt = $pdo->prepare("INSERT INTO sf5_imports (filename, gradeLevel, section, schoolYear, data) VALUES (?, ?, ?, ?, ?)");
            foreach ($data as $item) {
                $stmt->execute([
                    $item['filename'],
                    $item['gradeLevel'],
                    $item['section'],
                    $item['schoolYear'],
                    $item['data']
                ]);
            }
            logAuditEvent('BATCH_CREATE', 'SF5_IMPORT', null, ['count' => count($data)]);
            echo json_encode(['message' => 'Batch imports saved successfully']);
        } else {
            $stmt = $pdo->prepare("INSERT INTO sf5_imports (filename, gradeLevel, section, schoolYear, data) VALUES (?, ?, ?, ?, ?)");
            $stmt->execute([
                $data['filename'],
                $data['gradeLevel'],
                $data['section'],
                $data['schoolYear'],
                $data['data']
            ]);
            logAuditEvent('CREATE', 'SF5_IMPORT', (string)$pdo->lastInsertId());
            echo json_encode(['id' => $pdo->lastInsertId(), 'message' => 'Import saved successfully']);
        }
    }
    elseif ($method === 'DELETE') {
        if (isset($_GET['id'])) {
            $stmt = $pdo->prepare("DELETE FROM sf5_imports WHERE id = ?");
            $stmt->execute([$_GET['id']]);
            logAuditEvent('DELETE', 'SF5_IMPORT', $_GET['id']);
            echo json_encode(['message' => 'Import deleted successfully']);
        }
    }
    elseif ($method === 'PUT') {
        $data = json_decode(file_get_contents('php://input'), true);
        if (!isset($data['id'])) {
            http_response_code(400);
            echo json_encode(['error' => 'Import ID is required']);
            exit;
        }

        // Ensure template header row is persisted correctly.
        // If the frontend mistakenly sends rows without the header row,
        // SF5Repository will fallback to auto-detection (causing wrong Kinder/Standard display).
        // We normalize the payload here by:
        // - decoding data
        // - if it's an array and first row does NOT look like a header, prepend a correct header based on gradeLevel.
        $dataJson = $data['data'] ?? '[]';
        $decoded = json_decode($dataJson, true);
        if (is_array($decoded)) {
            $firstRow = is_array($decoded) && count($decoded) > 0 ? $decoded[0] : null;
            $firstText = is_array($firstRow) ? strtoupper(implode(' ', array_map(function($c){ return (string)$c; }, $firstRow))) : '';
            $looksLikeHeader = (strpos($firstText, 'LRN') !== false) && (strpos($firstText, 'LEARNER') !== false || strpos($firstText, 'LEARNER NAME') !== false);

            if (!$looksLikeHeader) {
                $grade = strtoupper((string)($data['gradeLevel'] ?? ''));
                $isGrade1 = (strpos($grade, 'G1') !== false) || (strpos($grade, 'GRADE 1') !== false) || ($grade === '1') || (strpos($grade, 'GRADE ONE') !== false);
                $isKinder = !$isGrade1 && (strpos($grade, 'KINDER') !== false);

                $kinderHeader = ['LRN','LEARNER NAME','SEX','SUMMATIVE ASSESSMENT STANDARD SCORE','INTERPRETATION','APPRAISAL'];
                $standardHeader = ['LRN','LEARNER NAME','SEX','GENERAL AVERAGE','ACTION TAKEN','DID NOT MEET EXPECTATIONS'];

                array_unshift($decoded, $isKinder ? $kinderHeader : $standardHeader);
                $dataJson = json_encode($decoded);
                $data['data'] = $dataJson;
            }
        }

        $stmt = $pdo->prepare("
            UPDATE sf5_imports
            SET filename = ?, gradeLevel = ?, section = ?, schoolYear = ?, data = ?
            WHERE id = ?
        ");
        $stmt->execute([
            $data['filename'],
            $data['gradeLevel'],
            $data['section'],
            $data['schoolYear'],
            $data['data'],
            $data['id']
        ]);
        logAuditEvent('UPDATE', 'SF5_IMPORT', (string)$data['id']);
        echo json_encode(['message' => 'Import updated successfully']);
    }
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode(['error' => $e->getMessage()]);
}
?>
