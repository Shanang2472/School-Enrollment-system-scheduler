<?php
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json');
require_once __DIR__ . '/auth_helper.php';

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
        $action = $data['action'] ?? '';
        if ($action === 'reset_password')     { resetPassword($data);  break; }
        if ($action === 'create_account')     { createAccount($data);  break; }
        if ($action === 'list_accounts')      { listAccounts();        break; }
        if ($action === 'update_account')     { updateAccount($data);  break; }
        if ($action === 'change_own_password') { changeOwnPassword($data); break; }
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

// ── Rate limiting ─────────────────────────────────────────────────────────────
// Checks the login_rate_limits table (created by security migration).
// Returns true if the IP is currently throttled.
function isRateLimited(string $ip): bool {
    global $pdo;
    try {
        // Purge old windows first
        $pdo->prepare("DELETE FROM login_rate_limits WHERE windowStart < DATE_SUB(NOW(), INTERVAL 15 MINUTE)")
            ->execute();

        $row = $pdo->prepare("SELECT attempts FROM login_rate_limits WHERE ipAddress = ? LIMIT 1");
        $row->execute([$ip]);
        $rec = $row->fetch();

        if (!$rec) {
            $pdo->prepare("INSERT INTO login_rate_limits (ipAddress, attempts, windowStart) VALUES (?, 1, NOW())")
                ->execute([$ip]);
            return false;
        }

        if ((int) $rec['attempts'] >= 20) {
            return true;
        }

        $pdo->prepare("UPDATE login_rate_limits SET attempts = attempts + 1 WHERE ipAddress = ?")
            ->execute([$ip]);
        return false;
    } catch (Throwable $e) {
        // If the table doesn't exist yet, fail open (allow login) and log.
        error_log('rate_limit check failed: ' . $e->getMessage());
        return false;
    }
}

// ── Login ─────────────────────────────────────────────────────────────────────
function login(array $data): void {
    global $pdo;

    $ip       = clientIpAddress();
    $username = trim((string) ($data['username'] ?? ''));
    $password = (string) ($data['password'] ?? '');

    if ($username === '' || $password === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Username and password required']);
        return;
    }

    // IP-level rate limit (20 attempts per 15-minute window)
    if (isRateLimited($ip)) {
        http_response_code(429);
        echo json_encode(['error' => 'Too many login attempts. Please try again later.']);
        return;
    }

    $stmt = $pdo->prepare(
        "SELECT id, username, password, role, accountStatus, linkedEntityType, linkedEntityId,
                failedLoginAttempts, lockedUntil, mfaSecret, mfaEnabled
         FROM users WHERE username = ? LIMIT 1"
    );
    $stmt->execute([$username]);
    $user = $stmt->fetch();

    // Always run password_verify to prevent timing-based username enumeration.
    $dummyHash = '$2y$10$invalidhashfortimingnormalization00000000000000000000';
    $hashToCheck = $user ? $user['password'] : $dummyHash;
    $passwordOk  = password_verify($password, $hashToCheck);

    if (!$user || $user['accountStatus'] !== 'ACTIVE') {
        http_response_code(401);
        echo json_encode(['error' => 'Invalid credentials']);
        return;
    }

    if (!empty($user['lockedUntil']) && strtotime($user['lockedUntil']) > time()) {
        http_response_code(423);
        echo json_encode(['error' => 'Account temporarily locked. Try again after 15 minutes.']);
        return;
    }

    if (!$passwordOk) {
        $attempts    = (int) $user['failedLoginAttempts'] + 1;
        $lockedUntil = $attempts >= 5 ? date('Y-m-d H:i:s', time() + 15 * 60) : null;
        $pdo->prepare("UPDATE users SET failedLoginAttempts = ?, lockedUntil = ? WHERE id = ?")
            ->execute([$attempts, $lockedUntil, $user['id']]);
        // Log failed attempt
        logAuditEvent('LOGIN_FAILED', 'AUTH', $user['id'], ['username' => $username, 'ip' => $ip]);
        http_response_code(401);
        echo json_encode(['error' => 'Invalid credentials']);
        return;
    }

    // ── MFA check for privileged roles ───────────────────────────────────────
    $mfaRequiredRoles = ['ADMIN', 'PRINCIPAL'];
    if (
        in_array($user['role'], $mfaRequiredRoles, true)
        && !empty($user['mfaEnabled'])
        && !empty($user['mfaSecret'])
    ) {
        $totpCode = trim((string) ($data['totpCode'] ?? ''));
        if ($totpCode === '') {
            // Signal the front-end that MFA is required; do not create a session yet.
            http_response_code(200);
            echo json_encode(['mfaRequired' => true]);
            return;
        }
        if (!verifyTotp($user['mfaSecret'], $totpCode)) {
            logAuditEvent('MFA_FAILED', 'AUTH', $user['id'], ['username' => $username]);
            http_response_code(401);
            echo json_encode(['error' => 'Invalid authenticator code']);
            return;
        }
    }

    // ── Create session ────────────────────────────────────────────────────────
    session_regenerate_id(true);
    $sessionId = hash('sha256', session_id());
    $expiresAt = date('Y-m-d H:i:s', time() + 8 * 60 * 60);

    $pdo->prepare(
        "INSERT INTO user_sessions
         (id, userId, expiresAt, revokedAt, lastActivityAt, ipAddress, userAgent, createdAt)
         VALUES (?, ?, ?, NULL, NOW(), ?, ?, NOW())"
    )->execute([
        $sessionId,
        $user['id'],
        $expiresAt,
        $ip,
        substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255),
    ]);

    $pdo->prepare(
        "UPDATE users SET failedLoginAttempts = 0, lockedUntil = NULL, lastLoginAt = NOW(), lastLoginIp = ? WHERE id = ?"
    )->execute([$ip, $user['id']]);

    $_SESSION['user'] = [
        'id'               => $user['id'],
        'username'         => $user['username'],
        'role'             => $user['role'],
        'linkedEntityType' => $user['linkedEntityType'] ?? null,
        'linkedEntityId'   => $user['linkedEntityId']   ?? null,
    ];

    logAuditEvent('LOGIN', 'AUTH', $user['id'], ['username' => $user['username'], 'ip' => $ip]);

    echo json_encode([
        'success'   => true,
        'user'      => $_SESSION['user'],
        'expiresAt' => $expiresAt,
    ]);
}

// ── TOTP verification (RFC 6238 / Google Authenticator compatible) ────────────
function verifyTotp(string $secret, string $code): bool {
    // Accepts a 6-digit code within a ±1 step window (30-second steps).
    $code = preg_replace('/\D/', '', $code);
    if (strlen($code) !== 6) return false;

    $secretDecoded = base32Decode($secret);
    if ($secretDecoded === false) return false;

    $timeStep = 30;
    $timestamp = time();

    for ($offset = -1; $offset <= 1; $offset++) {
        $t     = (int) floor(($timestamp + $offset * $timeStep) / $timeStep);
        $tPack = pack('N*', 0, $t);
        $hash  = hash_hmac('sha1', $tPack, $secretDecoded, true);
        $offset2 = ord($hash[strlen($hash) - 1]) & 0x0F;
        $otp = (
            ((ord($hash[$offset2])     & 0x7F) << 24) |
            ((ord($hash[$offset2 + 1]) & 0xFF) << 16) |
            ((ord($hash[$offset2 + 2]) & 0xFF) <<  8) |
             (ord($hash[$offset2 + 3]) & 0xFF)
        ) % 1000000;
        if (str_pad((string) $otp, 6, '0', STR_PAD_LEFT) === $code) {
            return true;
        }
    }
    return false;
}

function base32Decode(string $input): string|false {
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $input     = strtoupper(rtrim($input, '='));
    $output    = '';
    $buffer    = 0;
    $bitsLeft  = 0;

    for ($i = 0; $i < strlen($input); $i++) {
        $val = strpos($alphabet, $input[$i]);
        if ($val === false) return false;
        $buffer   = ($buffer << 5) | $val;
        $bitsLeft += 5;
        if ($bitsLeft >= 8) {
            $bitsLeft -= 8;
            $output   .= chr(($buffer >> $bitsLeft) & 0xFF);
        }
    }
    return $output;
}

// ── Logout ────────────────────────────────────────────────────────────────────
function logout(): void {
    global $pdo;

    if (!empty($_SESSION['user']['id'])) {
        $sessionId = hash('sha256', session_id());
        $pdo->prepare("UPDATE user_sessions SET revokedAt = NOW() WHERE id = ?")
            ->execute([$sessionId]);
        logAuditEvent('LOGOUT', 'AUTH', $_SESSION['user']['id']);
    }

    _destroySession();
    echo json_encode(['success' => true]);
}

// ── Account management ────────────────────────────────────────────────────────
function listAccounts(): void {
    global $pdo;
    requireApiUser(['ADMIN']);
    $stmt = $pdo->query(
        "SELECT id, username, role, accountStatus, linkedEntityType, linkedEntityId,
                lastLoginAt, mfaEnabled, failedLoginAttempts, lockedUntil
         FROM users ORDER BY role, username"
    );
    echo json_encode(['accounts' => $stmt->fetchAll()]);
}

function createAccount(array $data): void {
    global $pdo;
    requireApiUser(['ADMIN']);

    $username         = strtolower(trim((string) ($data['username']       ?? '')));
    $password         = (string) ($data['password']          ?? '');
    $role             = strtoupper(trim((string) ($data['role']           ?? '')));
    $linkedEntityId   = trim((string) ($data['linkedEntityId']   ?? ''));
    $linkedEntityType = trim((string) ($data['linkedEntityType'] ?? ''));

    if ($username === '' || strlen($password) < 12) {
        http_response_code(400);
        echo json_encode(['error' => 'Username and a password of at least 12 characters are required']);
        return;
    }

    $validRoles = ['TEACHER','STUDENT','ADVISER','PRINCIPAL','REGISTRAR','PARENT',
                   'ACCOUNTING','LIBRARIAN','GUIDANCE','NURSE','HR','MAINTENANCE'];
    if (!in_array($role, $validRoles, true)) {
        http_response_code(400);
        echo json_encode(['error' => 'Invalid portal role']);
        return;
    }

    if (in_array($role, ['TEACHER', 'STUDENT'], true) && $linkedEntityId === '') {
        http_response_code(400);
        echo json_encode(['error' => 'Select the linked teacher or student record']);
        return;
    }

    if ($role === 'TEACHER') $linkedEntityType = 'TEACHER';
    if ($role === 'STUDENT') $linkedEntityType = 'STUDENT';
    if ($role === 'PARENT')  $linkedEntityType = 'PARENT';

    // Validate linked record exists
    if ($linkedEntityType === 'TEACHER' && $linkedEntityId !== '') {
        $check = $pdo->prepare("SELECT id FROM teachers WHERE id = ?");
        $check->execute([$linkedEntityId]);
        if (!$check->fetch()) { http_response_code(404); echo json_encode(['error' => 'Linked teacher not found']); return; }
    } elseif ($linkedEntityType === 'STUDENT' && $linkedEntityId !== '') {
        $check = $pdo->prepare("SELECT id FROM students WHERE id = ?");
        $check->execute([$linkedEntityId]);
        if (!$check->fetch()) { http_response_code(404); echo json_encode(['error' => 'Linked student not found']); return; }
    }

    $id = 'u-' . bin2hex(random_bytes(8));
    try {
        $pdo->prepare(
            "INSERT INTO users (id, username, password, role, accountStatus, linkedEntityType, linkedEntityId)
             VALUES (?, ?, ?, ?, 'ACTIVE', ?, ?)"
        )->execute([$id, $username, password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]), $role, $linkedEntityType ?: null, $linkedEntityId ?: null]);
    } catch (PDOException $e) {
        if ($e->getCode() === '23000') {
            http_response_code(409);
            echo json_encode(['error' => 'Username already exists']);
            return;
        }
        throw $e;
    }

    if ($role === 'PARENT' && !empty($data['linkedStudentId'])) {
        try {
            $pdo->prepare(
                "INSERT IGNORE INTO parent_student_links (id, parentUserId, studentId, relationship) VALUES (?, ?, ?, ?)"
            )->execute(['psl-' . bin2hex(random_bytes(8)), $id, $data['linkedStudentId'], $data['relationship'] ?? null]);
        } catch (PDOException $ignored) {}
    }

    logAuditEvent('CREATE_ACCOUNT', 'USER', $id, ['role' => $role, 'linkedEntityId' => $linkedEntityId ?: null]);
    echo json_encode(['success' => true, 'id' => $id]);
}

function updateAccount(array $data): void {
    global $pdo;
    requireApiUser(['ADMIN']);

    $userId = trim((string) ($data['userId'] ?? ''));
    if ($userId === '') { http_response_code(400); echo json_encode(['error' => 'userId required']); return; }

    $fields = [];
    $params = [];

    if (isset($data['accountStatus']) && in_array($data['accountStatus'], ['ACTIVE','INACTIVE'], true)) {
        $fields[] = 'accountStatus = ?';
        $params[] = $data['accountStatus'];
    }
    if (isset($data['role'])) {
        $validRoles = ['ADMIN','TEACHER','STUDENT','ADVISER','PRINCIPAL','REGISTRAR','PARENT',
                       'ACCOUNTING','LIBRARIAN','GUIDANCE','NURSE','HR','MAINTENANCE'];
        if (!in_array(strtoupper($data['role']), $validRoles, true)) {
            http_response_code(400); echo json_encode(['error' => 'Invalid role']); return;
        }
        $fields[] = 'role = ?';
        $params[] = strtoupper($data['role']);
    }
    // Unlock manually
    if (!empty($data['unlock'])) {
        $fields[] = 'failedLoginAttempts = 0';
        $fields[] = 'lockedUntil = NULL';
    }

    if (empty($fields)) { http_response_code(400); echo json_encode(['error' => 'Nothing to update']); return; }

    $params[] = $userId;
    $pdo->prepare("UPDATE users SET " . implode(', ', $fields) . " WHERE id = ?")->execute($params);
    logAuditEvent('UPDATE_ACCOUNT', 'USER', $userId, ['changes' => array_keys($data)]);
    echo json_encode(['success' => true]);
}

function changeOwnPassword(array $data): void {
    global $pdo;
    $user = requireApiUser();

    $currentPassword = (string) ($data['currentPassword'] ?? '');
    $newPassword     = (string) ($data['newPassword']     ?? '');

    if (strlen($newPassword) < 12) {
        http_response_code(400);
        echo json_encode(['error' => 'New password must be at least 12 characters']);
        return;
    }

    $row = $pdo->prepare("SELECT password FROM users WHERE id = ? LIMIT 1");
    $row->execute([$user['id']]);
    $rec = $row->fetch();

    if (!$rec || !password_verify($currentPassword, $rec['password'])) {
        http_response_code(401);
        echo json_encode(['error' => 'Current password is incorrect']);
        return;
    }

    $pdo->prepare("UPDATE users SET password = ?, failedLoginAttempts = 0, lockedUntil = NULL WHERE id = ?")
        ->execute([password_hash($newPassword, PASSWORD_BCRYPT, ['cost' => 12]), $user['id']]);

    logAuditEvent('CHANGE_OWN_PASSWORD', 'USER', $user['id']);
    echo json_encode(['success' => true]);
}

function resetPassword(array $data): void {
    global $pdo;
    requireApiUser(['ADMIN']);

    $userId      = trim((string) ($data['userId']   ?? ''));
    $newPassword = (string) ($data['password'] ?? '');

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
    $stmt->execute([password_hash($newPassword, PASSWORD_BCRYPT, ['cost' => 12]), $userId]);

    if ($stmt->rowCount() < 1) {
        http_response_code(404);
        echo json_encode(['error' => 'User not found']);
        return;
    }

    logAuditEvent('PASSWORD_RESET', 'USER', $userId);
    echo json_encode(['success' => true]);
}
