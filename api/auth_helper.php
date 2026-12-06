<?php
// =============================================================================
// auth_helper.php — session management, auth guards, audit logging
// =============================================================================

if (!defined('DB_HOST')) {
    require_once __DIR__ . '/bootstrap.php';
}
require_once __DIR__ . '/db.php';

$sessionLifetimeSeconds = 8 * 60 * 60;

ini_set('session.cookie_httponly', '1');
ini_set('session.cookie_samesite', 'Strict');
ini_set('session.cookie_secure',   !empty($_SERVER['HTTPS']) ? '1' : '0');
ini_set('session.gc_maxlifetime',  (string) $sessionLifetimeSeconds);
ini_set('session.use_strict_mode', '1');

session_name('SAIS_SESSION');

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_start([
        'cookie_httponly' => true,
        'cookie_samesite' => 'Strict',
        'use_strict_mode' => true,
    ]);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function clientIpAddress(): string {
    // Trust only REMOTE_ADDR; never trust X-Forwarded-For without a trusted proxy.
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'), 0, 45);
}

function logAuditEvent(
    string  $action,
    ?string $entityType = null,
    ?string $entityId   = null,
    mixed   $details    = null
): void {
    global $pdo;

    $userId   = $_SESSION['user']['id']       ?? null;
    $username = $_SESSION['user']['username'] ?? null;

    try {
        $stmt = $pdo->prepare(
            "INSERT INTO audit_logs
             (userId, username, action, entityType, entityId, details, ipAddress, createdAt)
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW())"
        );
        $detailsJson = is_string($details) ? $details : json_encode($details);
        $stmt->execute([$userId, $username, $action, $entityType, $entityId, $detailsJson, clientIpAddress()]);
    } catch (Throwable $e) {
        error_log('audit_log write failed: ' . $e->getMessage());
    }
}

// ── Session validation ────────────────────────────────────────────────────────

function currentAuthenticatedUser(): ?array {
    global $pdo;

    if (empty($_SESSION['user']['id'])) {
        return null;
    }

    $sessionId = hash('sha256', session_id());

    $stmt = $pdo->prepare(
        "SELECT u.id, u.username, u.role, u.accountStatus, u.linkedEntityType, u.linkedEntityId
         FROM user_sessions s
         JOIN users u ON u.id = s.userId
         WHERE s.id = ?
           AND s.userId = ?
           AND s.revokedAt IS NULL
           AND s.expiresAt > NOW()
         LIMIT 1"
    );
    $stmt->execute([$sessionId, $_SESSION['user']['id']]);
    $user = $stmt->fetch();

    if (!$user || $user['accountStatus'] !== 'ACTIVE') {
        _destroySession();
        return null;
    }

    // Slide the last-activity timestamp.
    $pdo->prepare("UPDATE user_sessions SET lastActivityAt = NOW() WHERE id = ?")
        ->execute([$sessionId]);

    $_SESSION['user'] = [
        'id'               => $user['id'],
        'username'         => $user['username'],
        'role'             => $user['role'],
        'linkedEntityType' => $user['linkedEntityType'] ?? null,
        'linkedEntityId'   => $user['linkedEntityId']   ?? null,
    ];

    return $_SESSION['user'];
}

function requireApiUser(?array $allowedRoles = null): array {
    $user = currentAuthenticatedUser();

    if (!$user) {
        http_response_code(401);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Authentication required']);
        exit();
    }

    if ($allowedRoles !== null && !in_array($user['role'], $allowedRoles, true)) {
        http_response_code(403);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Permission denied']);
        exit();
    }

    return $user;
}

function _destroySession(): void {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(), '', time() - 42000,
            $params['path'], $params['domain'],
            $params['secure'], $params['httponly']
        );
    }
    session_destroy();
}
