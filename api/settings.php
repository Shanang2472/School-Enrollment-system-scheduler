<?php
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json');
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'GET') {
    requireApiUser(['ADMIN', 'ADVISER', 'PRINCIPAL']);
} else {
    requireApiUser(['ADMIN']);
}

try {
    switch ($method) {
        case 'GET':
            // Get all settings or specific setting
            if (isset($_GET['key'])) {
                $stmt = $pdo->prepare("SELECT * FROM settings WHERE setting_key = ?");
                $stmt->execute([$_GET['key']]);
                $setting = $stmt->fetch();
                if ($setting) {
                    echo json_encode($setting);
                } else {
                    http_response_code(404);
                    echo json_encode(['error' => 'Setting not found']);
                }
            } else {
                $stmt = $pdo->query("SELECT * FROM settings ORDER BY setting_key");
                $settings = $stmt->fetchAll();
                echo json_encode($settings);
            }
            break;

        case 'POST':
            // Check if this is a file upload request
            if (isset($_FILES['logo'])) {
                // Handle logo file upload
                $settingKey = $_POST['setting_key'] ?? '';
                $allowedKeys = ['certificate_school_logo', 'certificate_municipality_logo', 'system_logo', 'system_favicon'];

                if (!in_array($settingKey, $allowedKeys)) {
                    http_response_code(400);
                    echo json_encode(['error' => 'Invalid setting key for logo upload']);
                    break;
                }

                $file = $_FILES['logo'];
                $fileName = $file['name'];
                $fileTmpName = $file['tmp_name'];
                $fileSize = $file['size'];
                $fileError = $file['error'];

                // Validate file
                if ($fileError !== 0) {
                    http_response_code(400);
                    echo json_encode(['error' => 'File upload error']);
                    break;
                }

                // Check file size (max 5MB)
                if ($fileSize > 5 * 1024 * 1024) {
                    http_response_code(400);
                    echo json_encode(['error' => 'File size too large. Maximum 5MB allowed.']);
                    break;
                }

                // Check file type
                $allowedTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
                $fileType = mime_content_type($fileTmpName);
                if (!in_array($fileType, $allowedTypes)) {
                    http_response_code(400);
                    echo json_encode(['error' => 'Invalid file type. Only JPEG, PNG, GIF, and WebP are allowed.']);
                    break;
                }

                // Create uploads directory if it doesn't exist
                $uploadDir = '../uploads/logos/';
                if (!is_dir($uploadDir)) {
                    mkdir($uploadDir, 0755, true);
                }

                // Generate a fully random filename — never use the client-supplied name.
                // Map MIME type to a canonical safe extension.
                $mimeExtMap = [
                    'image/jpeg' => 'jpg',
                    'image/png'  => 'png',
                    'image/gif'  => 'gif',
                    'image/webp' => 'webp',
                ];
                $safeExtension  = $mimeExtMap[$fileType];
                $uniqueFileName = bin2hex(random_bytes(16)) . '.' . $safeExtension;
                $filePath       = $uploadDir . $uniqueFileName;

                // Move uploaded file
                if (move_uploaded_file($fileTmpName, $filePath)) {
                    // Save file path to database
                    $id = $_POST['id'] ?? uniqid('cert');
                    $description = $_POST['description'] ?? 'Logo file path';

                    $stmt = $pdo->prepare("
                        INSERT INTO settings (id, setting_key, setting_value, description)
                        VALUES (?, ?, ?, ?)
                        ON DUPLICATE KEY UPDATE
                        setting_value = VALUES(setting_value),
                        description = VALUES(description),
                        updated_at = CURRENT_TIMESTAMP
                    ");

                    $stmt->execute([$id, $settingKey, $filePath, $description]);

                    logAuditEvent('UPLOAD_LOGO', 'SETTING', $settingKey, ['file_path' => $filePath]);
                    echo json_encode([
                        'success' => true,
                        'message' => 'Logo uploaded and setting saved successfully',
                        'id' => $id,
                        'file_path' => $filePath
                    ]);
                } else {
                    http_response_code(500);
                    echo json_encode(['error' => 'Failed to save uploaded file']);
                }
                break;
            }

            // Regular JSON setting update
            $data = json_decode(file_get_contents('php://input'), true);

            if (!isset($data['setting_key']) || !isset($data['setting_value'])) {
                http_response_code(400);
                echo json_encode(['error' => 'setting_key and setting_value are required']);
                break;
            }

            $id = $data['id'] ?? uniqid('set');
            $description = $data['description'] ?? '';

            $stmt = $pdo->prepare("
                INSERT INTO settings (id, setting_key, setting_value, description)
                VALUES (?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                setting_value = VALUES(setting_value),
                description = VALUES(description),
                updated_at = CURRENT_TIMESTAMP
            ");

            $stmt->execute([$id, $data['setting_key'], $data['setting_value'], $description]);

            logAuditEvent('SAVE', 'SETTING', $data['setting_key']);
            echo json_encode([
                'success' => true,
                'message' => 'Setting saved successfully',
                'id' => $id
            ]);
            break;

        case 'PUT':
            // Update specific setting
            $data = json_decode(file_get_contents('php://input'), true);

            if (!isset($data['id']) || !isset($data['setting_value'])) {
                http_response_code(400);
                echo json_encode(['error' => 'id and setting_value are required']);
                break;
            }

            $stmt = $pdo->prepare("
                UPDATE settings
                SET setting_value = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            ");

            $stmt->execute([$data['setting_value'], $data['id']]);

            if ($stmt->rowCount() > 0) {
                logAuditEvent('UPDATE', 'SETTING', $data['id']);
                echo json_encode(['success' => true, 'message' => 'Setting updated successfully']);
            } else {
                http_response_code(404);
                echo json_encode(['error' => 'Setting not found']);
            }
            break;

        case 'DELETE':
            // Delete setting
            if (!isset($_GET['id'])) {
                http_response_code(400);
                echo json_encode(['error' => 'id parameter is required']);
                break;
            }

            $stmt = $pdo->prepare("DELETE FROM settings WHERE id = ?");
            $stmt->execute([$_GET['id']]);

            if ($stmt->rowCount() > 0) {
                logAuditEvent('DELETE', 'SETTING', $_GET['id']);
                echo json_encode(['success' => true, 'message' => 'Setting deleted successfully']);
            } else {
                http_response_code(404);
                echo json_encode(['error' => 'Setting not found']);
            }
            break;

        default:
            http_response_code(405);
            echo json_encode(['error' => 'Method not allowed']);
            break;
    }
} catch (Exception $e) {
    http_response_code(500);
    error_log('settings.php error: ' . $e->getMessage());
    echo json_encode(['error' => 'An internal server error occurred']);
}
?>
