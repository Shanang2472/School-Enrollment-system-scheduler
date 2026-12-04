<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    exit(0);
}

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user = $method === 'GET'
    ? requireApiUser(['ADMIN', 'ADVISER', 'PRINCIPAL'])
    : requireApiUser(['ADMIN', 'PRINCIPAL']);

try {
    if ($method === 'GET') {
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $gradeLevel = trim((string)($_GET['gradeLevel'] ?? ''));
        $result = ['subjects' => [], 'curricula' => [], 'curriculumSubjects' => [], 'assignments' => [], 'rooms' => []];

        $subjectSql = "SELECT * FROM subjects WHERE isActive = 1";
        $subjectParams = [];
        if ($gradeLevel !== '') {
            $subjectSql .= " AND gradeLevel = ?";
            $subjectParams[] = $gradeLevel;
        }
        $subjectSql .= " ORDER BY gradeLevel, name";
        $stmt = $pdo->prepare($subjectSql);
        $stmt->execute($subjectParams);
        $result['subjects'] = $stmt->fetchAll();

        $curriculumSql = "SELECT * FROM curricula";
        $curriculumParams = [];
        if ($schoolYear !== '') {
            $curriculumSql .= " WHERE schoolYear = ?";
            $curriculumParams[] = $schoolYear;
        }
        $curriculumSql .= " ORDER BY schoolYear DESC, version DESC";
        $stmt = $pdo->prepare($curriculumSql);
        $stmt->execute($curriculumParams);
        $result['curricula'] = $stmt->fetchAll();

        $membershipSql =
            "SELECT cs.*, s.name AS subjectName, s.code AS subjectCode, s.learningArea
             FROM curriculum_subjects cs
             JOIN subjects s ON s.id = cs.subjectId
             JOIN curricula c ON c.id = cs.curriculumId";
        $membershipParams = [];
        $membershipWhere = [];
        if ($schoolYear !== '') {
            $membershipWhere[] = "c.schoolYear = ?";
            $membershipParams[] = $schoolYear;
        }
        if ($gradeLevel !== '') {
            $membershipWhere[] = "cs.gradeLevel = ?";
            $membershipParams[] = $gradeLevel;
        }
        if ($membershipWhere) {
            $membershipSql .= " WHERE " . implode(' AND ', $membershipWhere);
        }
        $membershipSql .= " ORDER BY cs.gradeLevel, cs.sortOrder, s.name";
        $stmt = $pdo->prepare($membershipSql);
        $stmt->execute($membershipParams);
        $result['curriculumSubjects'] = $stmt->fetchAll();

        $assignmentSql =
            "SELECT ta.*, t.name AS teacherName, s.name AS subjectName, s.code AS subjectCode,
                    sec.name AS sectionName, sec.gradeLevel, sec.room
             FROM teaching_assignments ta
             JOIN teachers t ON t.id = ta.teacherId
             JOIN subjects s ON s.id = ta.subjectId
             JOIN sections sec ON sec.id = ta.sectionId";
        $assignmentParams = [];
        if ($schoolYear !== '') {
            $assignmentSql .= " WHERE ta.schoolYear = ?";
            $assignmentParams[] = $schoolYear;
        }
        $assignmentSql .= " ORDER BY sec.gradeLevel, sec.name, s.name";
        $stmt = $pdo->prepare($assignmentSql);
        $stmt->execute($assignmentParams);
        $result['assignments'] = $stmt->fetchAll();

        $result['rooms'] = $pdo->query("SELECT * FROM school_rooms WHERE isActive = 1 ORDER BY name")->fetchAll();
        echo json_encode($result);
        exit;
    }

    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $action = (string)($data['action'] ?? '');

    if ($method === 'POST' && $action === 'save_subject') {
        $id = trim((string)($data['id'] ?? ''));
        $name = trim((string)($data['name'] ?? ''));
        $code = strtoupper(trim((string)($data['code'] ?? '')));
        $gradeLevel = trim((string)($data['gradeLevel'] ?? ''));
        $learningArea = trim((string)($data['learningArea'] ?? ''));
        if ($name === '' || $code === '' || $gradeLevel === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Subject name, code, and grade level are required']);
            exit;
        }
        if (strlen($code) > 20 || strlen($name) > 100) {
            http_response_code(400);
            echo json_encode(['error' => 'Subject name or code is too long']);
            exit;
        }
        if ($id !== '') {
            $existingSubject = $pdo->prepare("SELECT gradeLevel FROM subjects WHERE id = ?");
            $existingSubject->execute([$id]);
            $existingGrade = $existingSubject->fetchColumn();
            if ($existingGrade && $existingGrade !== $gradeLevel) {
                $usage = $pdo->prepare(
                    "SELECT
                       (SELECT COUNT(*) FROM curriculum_subjects WHERE subjectId = ?) +
                       (SELECT COUNT(*) FROM teaching_assignments WHERE subjectId = ?) +
                       (SELECT COUNT(*) FROM schedules WHERE subjectId = ?) AS usageCount"
                );
                $usage->execute([$id, $id, $id]);
                if ((int)$usage->fetchColumn() > 0) {
                    http_response_code(409);
                    echo json_encode(['error' => 'Cannot change a subject grade level while it is used by a curriculum, assignment, or schedule']);
                    exit;
                }
            }
        }
        $id = $id !== '' ? $id : 'sub-' . uniqid();
        $stmt = $pdo->prepare(
            "INSERT INTO subjects (id, name, code, gradeLevel, learningArea, description, isActive)
             VALUES (?, ?, ?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE name=VALUES(name), code=VALUES(code), gradeLevel=VALUES(gradeLevel),
               learningArea=VALUES(learningArea), description=VALUES(description), isActive=1"
        );
        $stmt->execute([$id, $name, $code, $gradeLevel, $learningArea ?: null, $data['description'] ?? null]);
        logAuditEvent('SAVE', 'SUBJECT', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    if ($method === 'POST' && $action === 'save_curriculum') {
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        $name = trim((string)($data['name'] ?? ''));
        $version = trim((string)($data['version'] ?? ''));
        if ($schoolYear === '' || $name === '' || $version === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Curriculum name, school year, and version are required']);
            exit;
        }
        $id = trim((string)($data['id'] ?? ''));
        $id = $id !== '' ? $id : 'cur-' . uniqid();
        try {
            $pdo->beginTransaction();
            $stmt = $pdo->prepare(
                "INSERT INTO curricula (id, name, schoolYear, version, status, createdBy)
                 VALUES (?, ?, ?, ?, 'DRAFT', ?)"
            );
            $stmt->execute([$id, $name, $schoolYear, $version, $user['id']]);
            $source = $pdo->prepare(
                "SELECT id FROM curricula WHERE schoolYear = ? AND id <> ? ORDER BY status = 'ACTIVE' DESC, createdAt DESC LIMIT 1"
            );
            $source->execute([$schoolYear, $id]);
            $sourceId = $source->fetchColumn();
            if ($sourceId) {
                $copy = $pdo->prepare(
                    "INSERT INTO curriculum_subjects
                     (id, curriculumId, subjectId, gradeLevel, weeklyHours, isRequired, sortOrder)
                     SELECT CONCAT('cs-', SUBSTRING(SHA1(CONCAT(?, '|', gradeLevel, '|', subjectId)), 1, 24)),
                            ?, subjectId, gradeLevel, weeklyHours, isRequired, sortOrder
                     FROM curriculum_subjects WHERE curriculumId = ?"
                );
                $copy->execute([$id, $id, $sourceId]);
            }
            $pdo->commit();
        } catch (PDOException $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            if ($e->getCode() === '23000') {
                http_response_code(409);
                echo json_encode(['error' => 'A curriculum with this school year and version already exists']);
                exit;
            }
            throw $e;
        }
        logAuditEvent('SAVE', 'CURRICULUM', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    if ($method === 'POST' && $action === 'activate_curriculum') {
        $id = trim((string)($data['id'] ?? ''));
        $stmt = $pdo->prepare("SELECT schoolYear FROM curricula WHERE id = ?");
        $stmt->execute([$id]);
        $schoolYear = $stmt->fetchColumn();
        if (!$schoolYear) {
            http_response_code(404);
            echo json_encode(['error' => 'Curriculum not found']);
            exit;
        }
        $pdo->beginTransaction();
        $pdo->prepare("UPDATE curricula SET status = 'DRAFT' WHERE schoolYear = ?")->execute([$schoolYear]);
        $pdo->prepare("UPDATE curricula SET status = 'ACTIVE' WHERE id = ?")->execute([$id]);
        $pdo->commit();
        logAuditEvent('ACTIVATE', 'CURRICULUM', $id);
        echo json_encode(['success' => true]);
        exit;
    }

    if ($method === 'POST' && $action === 'set_curriculum_subject') {
        $curriculumId = trim((string)($data['curriculumId'] ?? ''));
        $subjectId = trim((string)($data['subjectId'] ?? ''));
        $gradeLevel = trim((string)($data['gradeLevel'] ?? ''));
        if (!$curriculumId || !$subjectId || !$gradeLevel) {
            http_response_code(400);
            echo json_encode(['error' => 'Curriculum, subject, and grade level are required']);
            exit;
        }
        $stmt = $pdo->prepare("SELECT id FROM subjects WHERE id = ? AND gradeLevel = ? AND isActive = 1");
        $stmt->execute([$subjectId, $gradeLevel]);
        if (!$stmt->fetchColumn()) {
            http_response_code(400);
            echo json_encode(['error' => 'Subject must be active and match the selected grade level']);
            exit;
        }
        $weeklyHours = $data['weeklyHours'] ?? null;
        if ($weeklyHours !== null && $weeklyHours !== '' && ((float)$weeklyHours < 0 || (float)$weeklyHours > 60)) {
            http_response_code(400);
            echo json_encode(['error' => 'Weekly hours must be between 0 and 60']);
            exit;
        }
        $id = 'cs-' . substr(sha1($curriculumId . '|' . $gradeLevel . '|' . $subjectId), 0, 24);
        $stmt = $pdo->prepare(
            "INSERT INTO curriculum_subjects
             (id, curriculumId, subjectId, gradeLevel, weeklyHours, isRequired, sortOrder)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE weeklyHours=VALUES(weeklyHours),
               isRequired=VALUES(isRequired), sortOrder=VALUES(sortOrder)"
        );
        $stmt->execute([
            $id,
            $curriculumId,
            $subjectId,
            $gradeLevel,
            $weeklyHours !== null && $weeklyHours !== '' ? $weeklyHours : null,
            !empty($data['isRequired']) ? 1 : 0,
            (int)($data['sortOrder'] ?? 0),
        ]);
        logAuditEvent('SET_CURRICULUM_SUBJECT', 'CURRICULUM_SUBJECT', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    if ($method === 'DELETE' && $action === 'curriculum_subject') {
        $id = trim((string)($_GET['id'] ?? ''));
        if (!$id) {
            http_response_code(400);
            echo json_encode(['error' => 'Curriculum subject id is required']);
            exit;
        }
        $pdo->prepare("DELETE FROM curriculum_subjects WHERE id = ?")->execute([$id]);
        logAuditEvent('REMOVE_CURRICULUM_SUBJECT', 'CURRICULUM_SUBJECT', $id);
        echo json_encode(['success' => true]);
        exit;
    }

    if ($method === 'POST' && $action === 'save_assignment') {
        $id = trim((string)($data['id'] ?? ''));
        $teacherId = trim((string)($data['teacherId'] ?? ''));
        $subjectId = trim((string)($data['subjectId'] ?? ''));
        $sectionId = trim((string)($data['sectionId'] ?? ''));
        $schoolYear = trim((string)($data['schoolYear'] ?? ''));
        $weeklyHours = (float)($data['weeklyHours'] ?? 0);
        if (!$teacherId || !$subjectId || !$sectionId || !$schoolYear || $weeklyHours < 0 || $weeklyHours > 60) {
            http_response_code(400);
            echo json_encode(['error' => 'Valid teacher, subject, section, school year, and workload (0-60 hours) are required']);
            exit;
        }

        $check = $pdo->prepare(
            "SELECT sec.gradeLevel, s.gradeLevel AS subjectGrade
             FROM sections sec
             JOIN subjects s ON s.id = ? AND s.isActive = 1
             WHERE sec.id = ? AND sec.schoolYear = ?"
        );
        $check->execute([$subjectId, $sectionId, $schoolYear]);
        $matching = $check->fetch();
        if (!$matching || $matching['gradeLevel'] !== $matching['subjectGrade']) {
            http_response_code(400);
            echo json_encode(['error' => 'The subject must match the section grade and school year']);
            exit;
        }
        $teacherCheck = $pdo->prepare("SELECT id FROM teachers WHERE id = ?");
        $teacherCheck->execute([$teacherId]);
        if (!$teacherCheck->fetchColumn()) {
            http_response_code(400);
            echo json_encode(['error' => 'Teacher not found']);
            exit;
        }

        $id = $id !== '' ? $id : 'asg-' . uniqid();
        $stmt = $pdo->prepare(
            "INSERT INTO teaching_assignments
             (id, teacherId, subjectId, sectionId, schoolYear, weeklyHours, isActive)
             VALUES (?, ?, ?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE teacherId=VALUES(teacherId), weeklyHours=VALUES(weeklyHours), isActive=1"
        );
        $stmt->execute([$id, $teacherId, $subjectId, $sectionId, $schoolYear, $weeklyHours]);
        logAuditEvent('SAVE', 'TEACHING_ASSIGNMENT', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    if ($method === 'DELETE' && $action === 'assignment') {
        $id = trim((string)($_GET['id'] ?? ''));
        if (!$id) {
            http_response_code(400);
            echo json_encode(['error' => 'Assignment id is required']);
            exit;
        }
        $pdo->prepare("DELETE FROM teaching_assignments WHERE id = ?")->execute([$id]);
        logAuditEvent('DELETE', 'TEACHING_ASSIGNMENT', $id);
        echo json_encode(['success' => true]);
        exit;
    }

    if ($method === 'POST' && $action === 'save_room') {
        $name = trim((string)($data['name'] ?? ''));
        if ($name === '') {
            http_response_code(400);
            echo json_encode(['error' => 'Room name is required']);
            exit;
        }
        $id = trim((string)($data['id'] ?? ''));
        $id = $id !== '' ? $id : 'room-' . substr(sha1(strtolower($name)), 0, 24);
        $stmt = $pdo->prepare(
            "INSERT INTO school_rooms (id, name, building, capacity, isActive)
             VALUES (?, ?, ?, ?, 1)
             ON DUPLICATE KEY UPDATE building=VALUES(building), capacity=VALUES(capacity), isActive=1"
        );
        $stmt->execute([$id, $name, $data['building'] ?? null, $data['capacity'] ?? null]);
        logAuditEvent('SAVE', 'ROOM', $id);
        echo json_encode(['success' => true, 'id' => $id]);
        exit;
    }

    http_response_code(400);
    echo json_encode(['error' => 'Unsupported academic management action']);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    http_response_code(500);
    echo json_encode(['error' => 'Academic management request failed']);
}
