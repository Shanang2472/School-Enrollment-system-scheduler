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

function getStudents() {
    global $pdo;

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
            $stmt = $pdo->prepare("INSERT INTO students (id, lrn, firstName, lastName, gender, gradeLevel, schoolYear, sectionId, previousSection, enrolledAt, generalAverage, actionTaken, didNotMeetExpectations, kinderStandardScore, kinderInterpretation, kinderAppraisal, enrollmentStatus, importBatch) 
                                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                                   ON DUPLICATE KEY UPDATE 
                                   firstName=VALUES(firstName), 
                                   lastName=VALUES(lastName), 
                                   gender=VALUES(gender), 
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
                                   importBatch=VALUES(importBatch)");
            
            foreach ($data as $student) {
                $id = $student['id'] ?? uniqid('stu');
                // Ensure ID doesn't contain 'temp' if we're persisting
                if (strpos($id, 'temp') === 0) $id = uniqid('stu');

                $stmt->execute([
                    $id,
                    $student['lrn'],
                    $student['firstName'],
                    $student['lastName'],
                    $student['gender'],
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
                    $student['importBatch'] ?? null
                ]);
            }
            $pdo->commit();
            echo json_encode(['success' => true, 'count' => count($data)]);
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

    $stmt = $pdo->prepare("INSERT INTO students (id, lrn, firstName, lastName, gender, gradeLevel, schoolYear, sectionId, previousSection, enrolledAt, generalAverage, actionTaken, didNotMeetExpectations, kinderStandardScore, kinderInterpretation, kinderAppraisal, enrollmentStatus, importBatch) 
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                           ON DUPLICATE KEY UPDATE 
                           firstName=VALUES(firstName), 
                           lastName=VALUES(lastName), 
                           gender=VALUES(gender), 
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
                           importBatch=VALUES(importBatch)");
    $stmt->execute([
        $id,
        $data['lrn'],
        $data['firstName'],
        $data['lastName'],
        $data['gender'],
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
        $data['importBatch'] ?? null
    ]);

    echo json_encode(['success' => true, 'id' => $id]);
}

function updateStudent() {
    global $pdo;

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
            $stmt = $pdo->prepare("UPDATE students SET lrn=?, firstName=?, lastName=?, gender=?, gradeLevel=?, schoolYear=?, sectionId=?, previousSection=?, enrolledAt=?, generalAverage=?, actionTaken=?, didNotMeetExpectations=?, kinderStandardScore=?, kinderInterpretation=?, kinderAppraisal=?, enrollmentStatus=?, importBatch=? WHERE id=?");
            
            foreach ($data as $student) {
                if (!isset($student['id'])) continue;
                
                $stmt->execute([
                    $student['lrn'],
                    $student['firstName'],
                    $student['lastName'],
                    $student['gender'],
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
                    $student['id']
                ]);
            }
            $pdo->commit();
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

    $stmt = $pdo->prepare("UPDATE students SET lrn=?, firstName=?, lastName=?, gender=?, gradeLevel=?, schoolYear=?, sectionId=?, previousSection=?, enrolledAt=?, generalAverage=?, actionTaken=?, didNotMeetExpectations=?, kinderStandardScore=?, kinderInterpretation=?, kinderAppraisal=?, enrollmentStatus=?, importBatch=? WHERE id=?");
    $stmt->execute([
        $data['lrn'],
        $data['firstName'],
        $data['lastName'],
        $data['gender'],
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
        $data['id']
    ]);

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

    echo json_encode(['success' => true]);
}
?>
