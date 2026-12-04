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

requireApiUser(['ADMIN']);

$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'DELETE') {
    deleteDuplicateSections();
} else {
    http_response_code(405);
    echo json_encode(['error' => 'Method not allowed. Use DELETE to remove duplicates']);
}

function deleteDuplicateSections() {
    global $pdo;

    try {
        // Start transaction
        $pdo->beginTransaction();

        // Find duplicate sections (same name and gradeLevel)
        $stmt = $pdo->query("
            SELECT name, gradeLevel, COUNT(*) as count
            FROM sections
            GROUP BY name, gradeLevel
            HAVING COUNT(*) > 1
            ORDER BY name, gradeLevel
        ");
        $duplicates = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $totalDeleted = 0;
        $deletedSections = [];

        foreach ($duplicates as $dup) {
            // Get all sections with this name and gradeLevel, ordered by created_at
            // Keep the oldest one, delete the rest
            $stmt = $pdo->prepare("
                SELECT id, name, gradeLevel, created_at
                FROM sections
                WHERE name = ? AND gradeLevel = ?
                ORDER BY created_at ASC
            ");
            $stmt->execute([$dup['name'], $dup['gradeLevel']]);
            $sections = $stmt->fetchAll(PDO::FETCH_ASSOC);

            // Skip the first one (oldest), delete the rest
            for ($i = 1; $i < count($sections); $i++) {
                $section = $sections[$i];

                // First, set sectionId to NULL for students in this section
                $updateStmt = $pdo->prepare("UPDATE students SET sectionId = NULL WHERE sectionId = ?");
                $updateStmt->execute([$section['id']]);

                // Then delete the section
                $deleteStmt = $pdo->prepare("DELETE FROM sections WHERE id = ?");
                $deleteStmt->execute([$section['id']]);

                $deletedSections[] = [
                    'id' => $section['id'],
                    'name' => $section['name'],
                    'gradeLevel' => $section['gradeLevel']
                ];
                $totalDeleted++;
            }
        }

        $pdo->commit();

        logAuditEvent('DELETE_DUPLICATES', 'SECTION', null, ['count' => $totalDeleted]);
        echo json_encode([
            'success' => true,
            'message' => "Deleted $totalDeleted duplicate sections",
            'deletedSections' => $deletedSections
        ]);

    } catch (Exception $e) {
        $pdo->rollBack();
        http_response_code(500);
        echo json_encode(['error' => 'Failed to delete duplicates: ' . $e->getMessage()]);
    }
}
?>
