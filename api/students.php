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
        getStudents();
        break;
    case 'POST':
        createStudent();
        break;
    case 'PUT':
        updateStudent();
        break;
    case 'DELETE':
        deleteStudent();
        break;
    default:
        http_response_code(405);
        echo json_encode(['error' => 'Method not allowed']);
        break;
}

function ensureSF1StudentColumns($pdo) {
    static $checked = false;
    if ($checked) return;
    $checked = true;
    $check = $pdo->query("SHOW COLUMNS FROM `students` LIKE 'sf1Remarks'")->fetch();
    if ($check) return;
    $cols = [
        'motherTongue' => 'VARCHAR(100) NULL',
        'ipGroup' => 'VARCHAR(100) NULL',
        'religion' => 'VARCHAR(100) NULL',
        'addressStreet' => 'VARCHAR(255) NULL',
        'addressBarangay' => 'VARCHAR(150) NULL',
        'addressCity' => 'VARCHAR(150) NULL',
        'addressProvince' => 'VARCHAR(150) NULL',
        'sf1Remarks' => 'VARCHAR(255) NULL',
    ];
    foreach ($cols as $col => $def) {
        $exists = $pdo->query("SHOW COLUMNS FROM `students` LIKE '$col'")->fetch();
        if (!$exists) {
            $pdo->exec("ALTER TABLE `students` ADD COLUMN `$col` $def");
        }
    }
}

function getStudents() {
    global $pdo;
    ensureSF1StudentColumns($pdo);

    $schoolYear = $_GET['schoolYear'] ?? null;

    if ($schoolYear) {
        $stmt = $pdo->prepare("SELECT * FROM students WHERE schoolYear = ? ORDER BY lastName, firstName");
        $stmt->execute([$schoolYear]);
    } else {
        $stmt = $pdo->query("SELECT * FROM students ORDER BY lastName, firstName");
    }
    
    $students = $stmt->fetchAll(PDO::FETCH_ASSOC);

    echo json_encode($students);
}

function createStudent() {
    global $pdo;
    ensureSF1StudentColumns($pdo);

    $data = json_decode(file_get_contents('php://input'), true);

    if (!$data) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid data']);
        return;
    }

    // Check if it's a batch creation (array of students)
    if (isset($data[0]) && is_array($data[0])) {
        $pdo->beginTransaction();
        try {
            $savedIds = [];
            $stmt = $pdo->prepare("INSERT INTO students (id, lrn, firstName, middleName, lastName, nameExtension, gender, dateOfBirth, placeOfBirth, citizenship, motherTongue, ipGroup, religion, address, addressStreet, addressBarangay, addressCity, addressProvince, contactNumber, email, previousSchool, previousGrade, gradeLevel, schoolYear, sectionId, previousSection, enrolledAt, generalAverage, actionTaken, didNotMeetExpectations, kinderStandardScore, kinderInterpretation, kinderAppraisal, enrollmentStatus, importBatch, sf1Remarks)
                                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                                   ON DUPLICATE KEY UPDATE 
                                   firstName=VALUES(firstName), 
                                   middleName=VALUES(middleName),
                                   lastName=VALUES(lastName), 
                                   nameExtension=VALUES(nameExtension),
                                   gender=VALUES(gender), 
                                   dateOfBirth=VALUES(dateOfBirth),
                                   placeOfBirth=VALUES(placeOfBirth),
                                   citizenship=VALUES(citizenship),
                                   motherTongue=VALUES(motherTongue),
                                   ipGroup=VALUES(ipGroup),
                                   religion=VALUES(religion),
                                   address=VALUES(address),
                                   addressStreet=VALUES(addressStreet),
                                   addressBarangay=VALUES(addressBarangay),
                                   addressCity=VALUES(addressCity),
                                   addressProvince=VALUES(addressProvince),
                                   contactNumber=VALUES(contactNumber),
                                   email=VALUES(email),
                                   previousSchool=VALUES(previousSchool),
                                   previousGrade=VALUES(previousGrade),
                                   gradeLevel=VALUES(gradeLevel), 
                                   sectionId=VALUES(sectionId), 
                                   previousSection=VALUES(previousSection), 
                                   enrolledAt=VALUES(enrolledAt), 
                                   generalAverage=VALUES(generalAverage), 
                                   actionTaken=VALUES(actionTaken), 
                                   didNotMeetExpectations=VALUES(didNotMeetExpectations),
                                   kinderStandardScore=VALUES(kinderStandardScore),
                                   kinderInterpretation=VALUES(kinderInterpretation),
                                   kinderAppraisal=VALUES(kinderAppraisal),
                                   enrollmentStatus=VALUES(enrollmentStatus),
                                   importBatch=VALUES(importBatch),
                                   sf1Remarks=VALUES(sf1Remarks)");
            
            foreach ($data as $student) {
                $id = $student['id'] ?? uniqid('stu');
                // Ensure ID doesn't contain 'temp' if we're persisting
                if (strpos($id, 'temp') === 0) $id = uniqid('stu');

                $stmt->execute([
                    $id,
                    $student['lrn'],
                    $student['firstName'],
                    $student['middleName'] ?? null,
                    $student['lastName'],
                    $student['nameExtension'] ?? null,
                    $student['gender'],
                    $student['dateOfBirth'] ?? null,
                    $student['placeOfBirth'] ?? null,
                    $student['citizenship'] ?? null,
                    $student['motherTongue'] ?? null,
                    $student['ipGroup'] ?? null,
                    $student['religion'] ?? null,
                    $student['address'] ?? null,
                    $student['addressStreet'] ?? null,
                    $student['addressBarangay'] ?? null,
                    $student['addressCity'] ?? null,
                    $student['addressProvince'] ?? null,
                    $student['contactNumber'] ?? null,
                    $student['email'] ?? null,
                    $student['previousSchool'] ?? null,
                    $student['previousGrade'] ?? null,
                    $student['gradeLevel'],
                    $student['schoolYear'],
                    $student['sectionId'] ?? null,
                    $student['previousSection'] ?? null,
                    $student['enrolledAt'] ?? date('Y-m-d'),
                    $student['generalAverage'] ?? null,
                    $student['actionTaken'] ?? null,
                    $student['didNotMeetExpectations'] ?? null,
                    $student['kinderStandardScore'] ?? null,
                    $student['kinderInterpretation'] ?? null,
                    $student['kinderAppraisal'] ?? null,
                    $student['enrollmentStatus'] ?? 'ENROLLED',
                    $student['importBatch'] ?? null,
                    $student['sf1Remarks'] ?? null
                ]);
                $savedIds[] = $id;
                $historyId = 'hist-' . uniqid();
                $history = $pdo->prepare(
                    "INSERT INTO enrollment_history
                     (id, studentId, schoolYear, gradeLevel, sectionId, status, enrolledAt, previousSchool, remarks)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
                     ON DUPLICATE KEY UPDATE
                     gradeLevel=VALUES(gradeLevel), sectionId=VALUES(sectionId),
                     status=VALUES(status), enrolledAt=VALUES(enrolledAt),
                     previousSchool=VALUES(previousSchool)"
                );
                $history->execute([
                    $historyId,
                    $id,
                    $student['schoolYear'],
                    $student['gradeLevel'],
                    $student['sectionId'] ?? null,
                    $student['enrollmentStatus'] ?? 'ENROLLED',
                    $student['enrolledAt'] ?? date('Y-m-d'),
                    $student['previousSchool'] ?? null,
                ]);
            }
            $pdo->commit();
            logAuditEvent('BATCH_CREATE_OR_UPDATE', 'STUDENT', null, ['count' => count($data)]);
            echo json_encode(['success' => true, 'count' => count($data), 'ids' => $savedIds]);
        } catch (Exception $e) {
            $pdo->rollBack();
            http_response_code(500);
            echo json_encode(['error' => $e->getMessage()]);
        }
        return;
    }

    // Single student creation
    $required = ['lrn', 'firstName', 'lastName', 'gender', 'gradeLevel', 'schoolYear'];
    foreach ($required as $field) {
        if (!isset($data[$field])) {
            http_response_code(400);
            echo json_encode(['error' => "Missing required field: $field"]);
            return;
        }
    }

    $id = $data['id'] ?? uniqid('stu');
    if (strpos($id, 'temp') === 0) $id = uniqid('stu');

    $stmt = $pdo->prepare("INSERT INTO students (id, lrn, firstName, middleName, lastName, nameExtension, gender, dateOfBirth, placeOfBirth, citizenship, motherTongue, ipGroup, religion, address, addressStreet, addressBarangay, addressCity, addressProvince, contactNumber, email, previousSchool, previousGrade, gradeLevel, schoolYear, sectionId, previousSection, enrolledAt, generalAverage, actionTaken, didNotMeetExpectations, kinderStandardScore, kinderInterpretation, kinderAppraisal, enrollmentStatus, importBatch, sf1Remarks)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                           ON DUPLICATE KEY UPDATE 
                           firstName=VALUES(firstName), 
                           middleName=VALUES(middleName),
                           lastName=VALUES(lastName), 
                           nameExtension=VALUES(nameExtension),
                           gender=VALUES(gender), 
                           dateOfBirth=VALUES(dateOfBirth),
                           placeOfBirth=VALUES(placeOfBirth),
                           citizenship=VALUES(citizenship),
                           motherTongue=VALUES(motherTongue),
                           ipGroup=VALUES(ipGroup),
                           religion=VALUES(religion),
                           address=VALUES(address),
                           addressStreet=VALUES(addressStreet),
                           addressBarangay=VALUES(addressBarangay),
                           addressCity=VALUES(addressCity),
                           addressProvince=VALUES(addressProvince),
                           contactNumber=VALUES(contactNumber),
                           email=VALUES(email),
                           previousSchool=VALUES(previousSchool),
                           previousGrade=VALUES(previousGrade),
                           gradeLevel=VALUES(gradeLevel), 
                           sectionId=VALUES(sectionId), 
                           previousSection=VALUES(previousSection), 
                           enrolledAt=VALUES(enrolledAt), 
                           generalAverage=VALUES(generalAverage), 
                           actionTaken=VALUES(actionTaken), 
                           didNotMeetExpectations=VALUES(didNotMeetExpectations),
                           kinderStandardScore=VALUES(kinderStandardScore),
                           kinderInterpretation=VALUES(kinderInterpretation),
                           kinderAppraisal=VALUES(kinderAppraisal),
                           enrollmentStatus=VALUES(enrollmentStatus),
                           importBatch=VALUES(importBatch),
                           sf1Remarks=VALUES(sf1Remarks)");
    $stmt->execute([
        $id,
        $data['lrn'],
        $data['firstName'],
        $data['middleName'] ?? null,
        $data['lastName'],
        $data['nameExtension'] ?? null,
        $data['gender'],
        $data['dateOfBirth'] ?? null,
        $data['placeOfBirth'] ?? null,
        $data['citizenship'] ?? null,
        $data['motherTongue'] ?? null,
        $data['ipGroup'] ?? null,
        $data['religion'] ?? null,
        $data['address'] ?? null,
        $data['addressStreet'] ?? null,
        $data['addressBarangay'] ?? null,
        $data['addressCity'] ?? null,
        $data['addressProvince'] ?? null,
        $data['contactNumber'] ?? null,
        $data['email'] ?? null,
        $data['previousSchool'] ?? null,
        $data['previousGrade'] ?? null,
        $data['gradeLevel'],
        $data['schoolYear'],
        $data['sectionId'] ?? null,
        $data['previousSection'] ?? null,
        $data['enrolledAt'] ?? date('Y-m-d'),
        $data['generalAverage'] ?? null,
        $data['actionTaken'] ?? null,
        $data['didNotMeetExpectations'] ?? null,
        $data['kinderStandardScore'] ?? null,
        $data['kinderInterpretation'] ?? null,
        $data['kinderAppraisal'] ?? null,
        $data['enrollmentStatus'] ?? 'ENROLLED',
        $data['importBatch'] ?? null,
        $data['sf1Remarks'] ?? null
    ]);

    $historyId = 'hist-' . uniqid();
    $history = $pdo->prepare(
        "INSERT INTO enrollment_history
         (id, studentId, schoolYear, gradeLevel, sectionId, status, enrolledAt, previousSchool, remarks)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON DUPLICATE KEY UPDATE
         gradeLevel=VALUES(gradeLevel), sectionId=VALUES(sectionId),
         status=VALUES(status), enrolledAt=VALUES(enrolledAt),
         previousSchool=VALUES(previousSchool)"
    );
    $history->execute([
        $historyId,
        $id,
        $data['schoolYear'],
        $data['gradeLevel'],
        $data['sectionId'] ?? null,
        $data['enrollmentStatus'] ?? 'ENROLLED',
        $data['enrolledAt'] ?? date('Y-m-d'),
        $data['previousSchool'] ?? null,
    ]);

    logAuditEvent('CREATE_OR_UPDATE', 'STUDENT', $id);
    echo json_encode(['success' => true, 'id' => $id]);
}

function updateStudent() {
    global $pdo;
    ensureSF1StudentColumns($pdo);

    $data = json_decode(file_get_contents('php://input'), true);

    if (!$data) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid data']);
        return;
    }

    // Check if it's a batch update (array of students)
    if (isset($data[0]) && is_array($data[0])) {
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare("UPDATE students SET lrn=?, firstName=?, middleName=?, lastName=?, nameExtension=?, gender=?, dateOfBirth=?, placeOfBirth=?, citizenship=?, motherTongue=?, ipGroup=?, religion=?, address=?, addressStreet=?, addressBarangay=?, addressCity=?, addressProvince=?, contactNumber=?, email=?, previousSchool=?, previousGrade=?, gradeLevel=?, schoolYear=?, sectionId=?, previousSection=?, enrolledAt=?, generalAverage=?, actionTaken=?, didNotMeetExpectations=?, kinderStandardScore=?, kinderInterpretation=?, kinderAppraisal=?, enrollmentStatus=?, importBatch=?, sf1Remarks=? WHERE id=?");
            
            foreach ($data as $student) {
                if (!isset($student['id'])) continue;
                
                $stmt->execute([
                    $student['lrn'],
                    $student['firstName'],
                    $student['middleName'] ?? null,
                    $student['lastName'],
                    $student['nameExtension'] ?? null,
                    $student['gender'],
                    $student['dateOfBirth'] ?? null,
                    $student['placeOfBirth'] ?? null,
                    $student['citizenship'] ?? null,
                    $student['motherTongue'] ?? null,
                    $student['ipGroup'] ?? null,
                    $student['religion'] ?? null,
                    $student['address'] ?? null,
                    $student['addressStreet'] ?? null,
                    $student['addressBarangay'] ?? null,
                    $student['addressCity'] ?? null,
                    $student['addressProvince'] ?? null,
                    $student['contactNumber'] ?? null,
                    $student['email'] ?? null,
                    $student['previousSchool'] ?? null,
                    $student['previousGrade'] ?? null,
                    $student['gradeLevel'],
                    $student['schoolYear'],
                    $student['sectionId'] ?? null,
                    $student['previousSection'] ?? null,
                    $student['enrolledAt'],
                    $student['generalAverage'] ?? null,
                    $student['actionTaken'] ?? null,
                    $student['didNotMeetExpectations'] ?? null,
                    $student['kinderStandardScore'] ?? null,
                    $student['kinderInterpretation'] ?? null,
                    $student['kinderAppraisal'] ?? null,
                    $student['enrollmentStatus'] ?? 'ENROLLED',
                    $student['importBatch'] ?? null,
                    $student['sf1Remarks'] ?? null,
                    $student['id']
                ]);
            }
            $pdo->commit();
            logAuditEvent('BATCH_UPDATE', 'STUDENT', null, ['count' => count($data)]);
            echo json_encode(['success' => true, 'count' => count($data)]);
        } catch (Exception $e) {
            $pdo->rollBack();
            http_response_code(500);
            echo json_encode(['error' => $e->getMessage()]);
        }
        return;
    }

    // Single student update
    if (!isset($data['id'])) {
        http_response_code(400);
        echo json_encode(['error' => 'Student ID required']);
        return;
    }

    $stmt = $pdo->prepare("UPDATE students SET lrn=?, firstName=?, middleName=?, lastName=?, nameExtension=?, gender=?, dateOfBirth=?, placeOfBirth=?, citizenship=?, motherTongue=?, ipGroup=?, religion=?, address=?, addressStreet=?, addressBarangay=?, addressCity=?, addressProvince=?, contactNumber=?, email=?, previousSchool=?, previousGrade=?, gradeLevel=?, schoolYear=?, sectionId=?, previousSection=?, enrolledAt=?, generalAverage=?, actionTaken=?, didNotMeetExpectations=?, kinderStandardScore=?, kinderInterpretation=?, kinderAppraisal=?, enrollmentStatus=?, importBatch=?, sf1Remarks=? WHERE id=?");
    $stmt->execute([
        $data['lrn'],
        $data['firstName'],
        $data['middleName'] ?? null,
        $data['lastName'],
        $data['nameExtension'] ?? null,
        $data['gender'],
        $data['dateOfBirth'] ?? null,
        $data['placeOfBirth'] ?? null,
        $data['citizenship'] ?? null,
        $data['motherTongue'] ?? null,
        $data['ipGroup'] ?? null,
        $data['religion'] ?? null,
        $data['address'] ?? null,
        $data['addressStreet'] ?? null,
        $data['addressBarangay'] ?? null,
        $data['addressCity'] ?? null,
        $data['addressProvince'] ?? null,
        $data['contactNumber'] ?? null,
        $data['email'] ?? null,
        $data['previousSchool'] ?? null,
        $data['previousGrade'] ?? null,
        $data['gradeLevel'],
        $data['schoolYear'],
        $data['sectionId'] ?? null,
        $data['previousSection'] ?? null,
        $data['enrolledAt'],
        $data['generalAverage'] ?? null,
        $data['actionTaken'] ?? null,
        $data['didNotMeetExpectations'] ?? null,
        $data['kinderStandardScore'] ?? null,
        $data['kinderInterpretation'] ?? null,
        $data['kinderAppraisal'] ?? null,
        $data['enrollmentStatus'] ?? 'ENROLLED',
        $data['importBatch'] ?? null,
        $data['sf1Remarks'] ?? null,
        $data['id']
    ]);

    $history = $pdo->prepare(
        "INSERT INTO enrollment_history
         (id, studentId, schoolYear, gradeLevel, sectionId, status, enrolledAt, previousSchool)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
         gradeLevel=VALUES(gradeLevel), sectionId=VALUES(sectionId),
         status=VALUES(status), enrolledAt=VALUES(enrolledAt),
         previousSchool=VALUES(previousSchool)"
    );
    $history->execute([
        'hist-' . uniqid(),
        $data['id'],
        $data['schoolYear'],
        $data['gradeLevel'],
        $data['sectionId'] ?? null,
        $data['enrollmentStatus'] ?? 'ENROLLED',
        $data['enrolledAt'] ?? date('Y-m-d'),
        $data['previousSchool'] ?? null,
    ]);

    logAuditEvent('UPDATE', 'STUDENT', $data['id']);
    echo json_encode(['success' => true]);
}

function deleteStudent() {
    global $pdo;

    $id = $_GET['id'] ?? '';

    if (!$id) {
        http_response_code(400);
        echo json_encode(['error' => 'Student ID required']);
        return;
    }

    $stmt = $pdo->prepare("DELETE FROM students WHERE id=?");
    $stmt->execute([$id]);

    logAuditEvent('DELETE', 'STUDENT', $id);
    echo json_encode(['success' => true]);
}
?>
