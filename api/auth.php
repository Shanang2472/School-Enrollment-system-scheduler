<?php
header('Content-Type: application/json');
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];

switch ($method) {
    case 'GET':
        if (isset($_GET['action']) && $_GET['action'] === 'branding') {
            $keys = ['system_name', 'system_short_name', 'system_tagline', 'system_logo', 'system_version', 'system_available_years', 'current_school_year'];
            $placeholders = implode(',', array_fill(0, count($keys), '?'));
            $stmt = $pdo->prepare("SELECT setting_key, setting_value FROM settings WHERE setting_key IN ($placeholders)");
            $stmt->execute($keys);
            echo json_encode(['settings' => $stmt->fetchAll()]);
            break;
        }

        $user = currentAuthenticatedUser();
        if (!$user) {
            http_response_code(401);
            echo json_encode(['error' => 'No active session']);
            break;
        }
        echo json_encode(['success' => true, 'user' => $user]);
        break;

    case 'POST':
        $data = json_decode(file_get_contents('php://input'), true);
        if (($data['action'] ?? '') === 'reset_password') {
            resetPassword($data);
            break;
        }
        login($data);
        break;

    case 'DELETE':
        logout();
        break;

    default:
        http_response_code(405);
        echo json_encode(['error' => 'Method not allowed']);
        break;
}

function login($data) {
    global $pdo;
    $username = trim((string)($data['username'] ?? ''));
    $password = (string)($data['password'] ?? '');

    if ($username === '' || $password === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Username and password required']);
        return;
    }

    $stmt = $pdo->prepare(
        "SELECT id, username, password, role, accountStatus, failedLoginAttempts, lockedUntil
         FROM users WHERE username = ? LIMIT 1"
    );
    $stmt->execute([$username]);
    $user = $stmt->fetch();

    if (!$user || $user['accountStatus'] !== 'ACTIVE') {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid credentials']);
        return;
    }

    if (!empty($user['lockedUntil']) && strtotime($user['lockedUntil']) > time()) {
        http_response_code(423);
        echo json_encode(['error' => 'Account temporarily locked']);
        return;
    }

    if (!$user || !password_verify($password, $user['password'])) {
        if ($user) {
            $attempts = (int)$user['failedLoginAttempts'] + 1;
            $lockedUntil = $attempts >= 5 ? date('Y-m-d H:i:s', time() + 15 * 60) : null;
            $update = $pdo->prepare(
                "UPDATE users SET failedLoginAttempts = ?, lockedUntil = ? WHERE id = ?"
            );
            $update->execute([$attempts, $lockedUntil, $user['id']]);
        }
        http_response_code(401);
        echo json_encode(['error' => 'Invalid credentials']);
        return;
    }

    session_regenerate_id(true);
    $sessionId = hash('sha256', session_id());
    $expiresAt = date('Y-m-d H:i:s', time() + 8 * 60 * 60);

    $insert = $pdo->prepare(
        "INSERT INTO user_sessions
         (id, userId, expiresAt, revokedAt, lastActivityAt, ipAddress, userAgent, createdAt)
         VALUES (?, ?, ?, NULL, NOW(), ?, ?, NOW())"
    );
    $insert->execute([
        $sessionId,
        $user['id'],
        $expiresAt,
        clientIpAddress(),
        substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
    ]);

    $update = $pdo->prepare(
        "UPDATE users
         SET failedLoginAttempts = 0, lockedUntil = NULL, lastLoginAt = NOW(), lastLoginIp = ?
         WHERE id = ?"
    );
    $update->execute([clientIpAddress(), $user['id']]);

    $_SESSION['user'] = [
        'id' => $user['id'],
        'username' => $user['username'],
        'role' => $user['role'],
    ];

    logAuditEvent('LOGIN', 'AUTH', $user['id'], ['username' => $user['username']]);

    echo json_encode([
        'success' => true,
        'user' => $_SESSION['user'],
        'expiresAt' => $expiresAt,
    ]);
}

function logout() {
    global $pdo;

    if (!empty($_SESSION['user']['id'])) {
        $sessionId = hash('sha256', session_id());
        $stmt = $pdo->prepare(
            "UPDATE user_sessions SET revokedAt = NOW() WHERE id = ?"
        );
        $stmt->execute([$sessionId]);
        logAuditEvent('LOGOUT', 'AUTH', $_SESSION['user']['id']);
    }

    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $params['path'], $params['domain'], $params['secure'], $params['httponly']);
    }
    session_destroy();

    echo json_encode(['success' => true]);
}

function resetPassword($data) {
    global $pdo;

    requireApiUser(['ADMIN']);

    $userId = trim((string)($data['userId'] ?? ''));
    $newPassword = (string)($data['password'] ?? '');

    if ($userId === '' || strlen($newPassword) < 12) {
        http_response_code(400);
        echo json_encode(['error' => 'A user and a password of at least 12 characters are required']);
        return;
    }

    $stmt = $pdo->prepare(
        "UPDATE users
         SET password = ?, failedLoginAttempts = 0, lockedUntil = NULL,
             passwordResetTokenHash = NULL, passwordResetExpiresAt = NULL
         WHERE id = ?"
    );
    $stmt->execute([password_hash($newPassword, PASSWORD_DEFAULT), $userId]);

    if ($stmt->rowCount() < 1) {
        http_response_code(404);
        echo json_encode(['error' => 'User not found']);
        return;
    }

    logAuditEvent('PASSWORD_RESET', 'USER', $userId);
    echo json_encode(['success' => true]);
}
