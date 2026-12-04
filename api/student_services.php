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

$action = $_GET['action'] ?? '';
$data = json_decode(file_get_contents('php://input'), true);
if (!$data && !empty($_POST)) {
    $data = $_POST;
}
$data = $data ?: [];

function jsonRow($row) {
    echo json_encode($row ?: []);
}

try {
    if ($method === 'GET') {
        $studentId = trim((string)($_GET['studentId'] ?? ''));

        if ($action === 'requirements') {
            $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
            $stmt = $pdo->query(
                "SELECT * FROM enrollment_requirements
                 WHERE isActive = 1
                 ORDER BY sortOrder, name"
            );
            echo json_encode($stmt->fetchAll());
            exit;
        }

        if (!$studentId) {
            if ($action === 'families') {
                $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
                if ($schoolYear !== '') {
                    $stmt = $pdo->prepare(
                        "SELECT sf.* FROM student_family sf
                         INNER JOIN students s ON s.id = sf.studentId
                         WHERE s.schoolYear = ?"
                    );
                    $stmt->execute([$schoolYear]);
                } else {
                    $stmt = $pdo->query("SELECT * FROM student_family");
                }
                echo json_encode($stmt->fetchAll());
                exit;
            }
            if ($action === 'applications') {
                $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
                $sql = "SELECT * FROM enrollment_applications";
                $params = [];
                if ($schoolYear !== '') {
                    $sql .= " WHERE schoolYear = ?";
                    $params[] = $schoolYear;
                }
                $sql .= " ORDER BY submittedAt DESC";
                $stmt = $pdo->prepare($sql);
                $stmt->execute($params);
                echo json_encode($stmt->fetchAll());
                exit;
            }
            http_response_code(400);
            echo json_encode(['error' => 'studentId is required']);
            exit;
        }

        $result = ['studentId' => $studentId];

        $stmt = $pdo->prepare("SELECT * FROM student_family WHERE studentId = ?");
        $stmt->execute([$studentId]);
        $result['family'] = $stmt->fetch() ?: null;

        $stmt = $pdo->prepare("SELECT * FROM student_documents WHERE studentId = ? ORDER BY uploadedAt DESC");
        $stmt->execute([$studentId]);
        $result['documents'] = $stmt->fetchAll();

        $stmt = $pdo->prepare("SELECT * FROM enrollment_history WHERE studentId = ? ORDER BY schoolYear DESC");
        $stmt->execute([$studentId]);
        $result['history'] = $stmt->fetchAll();

        $stmt = $pdo->prepare("SELECT * FROM enrollment_applications WHERE studentId = ? ORDER BY submittedAt DESC");
        $stmt->execute([$studentId]);
        $result['applications'] = $stmt->fetchAll();

        $stmt = $pdo->prepare("SELECT * FROM student_transfers WHERE studentId = ? ORDER BY transferDate DESC");
        $stmt->execute([$studentId]);
        $result['transfers'] = $stmt->fetchAll();

        $stmt = $pdo->prepare("SELECT * FROM student_withdrawals WHERE studentId = ? ORDER BY withdrawalDate DESC");
        $stmt->execute([$studentId]);
        $result['withdrawals'] = $stmt->fetchAll();

        echo json_encode($result);
        exit;
    }

    if ($method === 'POST') {
        $action = $action ?: (string)($data['action'] ?? '');

        if ($action === 'family') {
            $studentId = trim((string)($data['studentId'] ?? ''));
            if ($studentId === '') {
                http_response_code(400);
                echo json_encode(['error' => 'studentId is required']);
                exit;
            }

            $sql = "INSERT INTO student_family
                (studentId, fatherName, fatherContact, motherName, motherContact, guardianName,
                 guardianRelationship, guardianContact, guardianAddress, emergencyContactName,
                 emergencyContactNumber, emergencyRelationship)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                fatherName=VALUES(fatherName), fatherContact=VALUES(fatherContact),
                motherName=VALUES(motherName), motherContact=VALUES(motherContact),
                guardianName=VALUES(guardianName), guardianRelationship=VALUES(guardianRelationship),
                guardianContact=VALUES(guardianContact), guardianAddress=VALUES(guardianAddress),
                emergencyContactName=VALUES(emergencyContactName),
                emergencyContactNumber=VALUES(emergencyContactNumber),
                emergencyRelationship=VALUES(emergencyRelationship)";
            $stmt = $pdo->prepare($sql);
            $stmt->execute([
                $studentId,
                $data['fatherName'] ?? null,
                $data['fatherContact'] ?? null,
                $data['motherName'] ?? null,
                $data['motherContact'] ?? null,
                $data['guardianName'] ?? null,
                $data['guardianRelationship'] ?? null,
                $data['guardianContact'] ?? null,
                $data['guardianAddress'] ?? null,
                $data['emergencyContactName'] ?? null,
                $data['emergencyContactNumber'] ?? null,
                $data['emergencyRelationship'] ?? null,
            ]);
            logAuditEvent('SAVE_FAMILY', 'STUDENT', $studentId);
            echo json_encode(['success' => true]);
            exit;
        }

        if ($action === 'family_batch') {
            $items = isset($data['items']) && is_array($data['items']) ? $data['items'] : (isset($data[0]) ? $data : []);
            if (!is_array($items) || count($items) === 0) {
                echo json_encode(['success' => true, 'count' => 0]);
                exit;
            }
            $pdo->beginTransaction();
            try {
                $sql = "INSERT INTO student_family
                    (studentId, fatherName, fatherContact, motherName, motherContact, guardianName,
                     guardianRelationship, guardianContact, guardianAddress, emergencyContactName,
                     emergencyContactNumber, emergencyRelationship)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON DUPLICATE KEY UPDATE
                    fatherName=COALESCE(VALUES(fatherName), fatherName),
                    fatherContact=COALESCE(VALUES(fatherContact), fatherContact),
                    motherName=COALESCE(VALUES(motherName), motherName),
                    motherContact=COALESCE(VALUES(motherContact), motherContact),
                    guardianName=COALESCE(VALUES(guardianName), guardianName),
                    guardianRelationship=COALESCE(VALUES(guardianRelationship), guardianRelationship),
                    guardianContact=COALESCE(VALUES(guardianContact), guardianContact),
                    guardianAddress=COALESCE(VALUES(guardianAddress), guardianAddress),
                    emergencyContactName=COALESCE(VALUES(emergencyContactName), emergencyContactName),
                    emergencyContactNumber=COALESCE(VALUES(emergencyContactNumber), emergencyContactNumber),
                    emergencyRelationship=COALESCE(VALUES(emergencyRelationship), emergencyRelationship)";
                $stmt = $pdo->prepare($sql);
                $count = 0;
                foreach ($items as $item) {
                    $sid = trim((string)($item['studentId'] ?? ''));
                    if ($sid === '') continue;
                    $stmt->execute([
                        $sid,
                        $item['fatherName'] ?? null,
                        $item['fatherContact'] ?? null,
                        $item['motherName'] ?? null,
                        $item['motherContact'] ?? null,
                        $item['guardianName'] ?? null,
                        $item['guardianRelationship'] ?? null,
                        $item['guardianContact'] ?? null,
                        $item['guardianAddress'] ?? null,
                        $item['emergencyContactName'] ?? null,
                        $item['emergencyContactNumber'] ?? null,
                        $item['emergencyRelationship'] ?? null,
                    ]);
                    $count++;
                }
                $pdo->commit();
                logAuditEvent('SAVE_FAMILY_BATCH', 'STUDENT', null, ['count' => $count]);
                echo json_encode(['success' => true, 'count' => $count]);
            } catch (Throwable $e) {
                $pdo->rollBack();
                throw $e;
            }
            exit;
        }

        if ($action === 'application') {
            $required = ['lrn', 'firstName', 'lastName', 'gender', 'gradeLevel', 'schoolYear'];
            foreach ($required as $field) {
                if (!isset($data[$field]) || trim((string)$data[$field]) === '') {
                    http_response_code(400);
                    echo json_encode(['error' => "Missing required field: $field"]);
                    exit;
                }
            }

            $stmt = $pdo->prepare(
                "SELECT id FROM students WHERE lrn = ? AND schoolYear = ? LIMIT 1"
            );
            $stmt->execute([$data['lrn'], $data['schoolYear']]);
            if ($stmt->fetch()) {
                http_response_code(409);
                echo json_encode(['error' => 'The student is already enrolled for this school year']);
                exit;
            }

            $id = 'enr-' . uniqid();
            $stmt = $pdo->prepare(
                "INSERT INTO enrollment_applications
                 (id, studentId, lrn, firstName, middleName, lastName, nameExtension, gender,
                  gradeLevel, schoolYear, enrollmentType, status, applicationData)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'APPLICATION', ?)"
            );
            $stmt->execute([
                $id,
                $data['studentId'] ?? null,
                $data['lrn'],
                $data['firstName'],
                $data['middleName'] ?? null,
                $data['lastName'],
                $data['nameExtension'] ?? null,
                $data['gender'],
                $data['gradeLevel'],
                $data['schoolYear'],
                $data['enrollmentType'] ?? 'NEW',
                json_encode($data),
            ]);
            logAuditEvent('CREATE_APPLICATION', 'ENROLLMENT_APPLICATION', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'review_application') {
            $id = trim((string)($data['id'] ?? ''));
            $status = trim((string)($data['status'] ?? ''));
            if ($id === '' || !in_array($status, ['APPROVED', 'REJECTED', 'CORRECTION_REQUESTED'], true)) {
                http_response_code(400);
                echo json_encode(['error' => 'A valid application id and status are required']);
                exit;
            }

            $stmt = $pdo->prepare(
                "UPDATE enrollment_applications
                 SET status = ?, reviewedBy = ?, reviewedAt = NOW(), reviewNotes = ?
                 WHERE id = ?"
            );
            $stmt->execute([
                $status,
                $_SESSION['user']['id'] ?? null,
                $data['reviewNotes'] ?? null,
                $id,
            ]);
            logAuditEvent('REVIEW_APPLICATION', 'ENROLLMENT_APPLICATION', $id, ['status' => $status]);
            echo json_encode(['success' => true]);
            exit;
        }

        if ($action === 'transfer') {
            $studentId = trim((string)($data['studentId'] ?? ''));
            $transferDate = trim((string)($data['transferDate'] ?? date('Y-m-d')));
            if ($studentId === '') {
                http_response_code(400);
                echo json_encode(['error' => 'studentId is required']);
                exit;
            }
            $id = 'trf-' . uniqid();
            $stmt = $pdo->prepare(
                "INSERT INTO student_transfers
                 (id, studentId, transferDate, transferType, fromSchool, toSchool, reason, remarks, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'RECORDED')"
            );
            $stmt->execute([
                $id,
                $studentId,
                $transferDate,
                $data['transferType'] ?? 'OUT',
                $data['fromSchool'] ?? null,
                $data['toSchool'] ?? null,
                $data['reason'] ?? null,
                $data['remarks'] ?? null,
            ]);
            logAuditEvent('TRANSFER', 'STUDENT', $studentId);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'withdrawal') {
            $studentId = trim((string)($data['studentId'] ?? ''));
            $reason = trim((string)($data['reason'] ?? ''));
            if ($studentId === '' || $reason === '') {
                http_response_code(400);
                echo json_encode(['error' => 'studentId and reason are required']);
                exit;
            }
            $id = 'wd-' . uniqid();
            $stmt = $pdo->prepare(
                "INSERT INTO student_withdrawals
                 (id, studentId, withdrawalDate, reason, remarks, status)
                 VALUES (?, ?, ?, ?, ?, 'RECORDED')"
            );
            $stmt->execute([
                $id,
                $studentId,
                $data['withdrawalDate'] ?? date('Y-m-d'),
                $reason,
                $data['remarks'] ?? null,
            ]);
            $update = $pdo->prepare(
                "UPDATE students SET enrollmentStatus = 'WITHDRAWN' WHERE id = ?"
            );
            $update->execute([$studentId]);
            logAuditEvent('WITHDRAW', 'STUDENT', $studentId);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'document') {
            $studentId = trim((string)($data['studentId'] ?? ($_POST['studentId'] ?? '')));
            $documentType = trim((string)($data['documentType'] ?? ($_POST['documentType'] ?? '')));
            if ($studentId === '' || $documentType === '') {
                http_response_code(400);
                echo json_encode(['error' => 'studentId and documentType are required']);
                exit;
            }

            $fileName = null;
            $filePath = null;
            if (!empty($_FILES['document'])) {
                $file = $_FILES['document'];
                $allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
                $type = mime_content_type($file['tmp_name']);
                if ($file['error'] !== UPLOAD_ERR_OK || !in_array($type, $allowed, true) || $file['size'] > 5 * 1024 * 1024) {
                    http_response_code(400);
                    echo json_encode(['error' => 'Document must be PDF/JPEG/PNG/WebP and no larger than 5 MB']);
                    exit;
                }
                $uploadDir = __DIR__ . '/../uploads/student-documents/';
                if (!is_dir($uploadDir)) {
                    mkdir($uploadDir, 0755, true);
                }
                $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
                $fileName = basename($file['name']);
                $uniqueName = 'doc_' . uniqid() . '.' . $extension;
                $absolutePath = $uploadDir . $uniqueName;
                if (!move_uploaded_file($file['tmp_name'], $absolutePath)) {
                    http_response_code(500);
                    echo json_encode(['error' => 'Failed to store uploaded document']);
                    exit;
                }
                $filePath = '../uploads/student-documents/' . $uniqueName;
            }

            $id = 'doc-' . uniqid();
            $stmt = $pdo->prepare(
                "INSERT INTO student_documents
                 (id, studentId, documentType, fileName, filePath, status, remarks)
                 VALUES (?, ?, ?, ?, ?, 'PENDING', ?)"
            );
            $stmt->execute([
                $id,
                $studentId,
                $documentType,
                $fileName,
                $filePath,
                $data['remarks'] ?? null,
            ]);
            logAuditEvent('UPLOAD_DOCUMENT', 'STUDENT_DOCUMENT', $id);
            echo json_encode(['success' => true, 'id' => $id, 'filePath' => $filePath]);
            exit;
        }

        http_response_code(400);
        echo json_encode(['error' => 'Unknown action']);
        exit;
    }

    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500);
    echo json_encode(['error' => 'Server error: ' . $e->getMessage()]);
}
