<?php
// =============================================================================
// security.php — Security & Compliance Module API
// Access: ADMIN only (all endpoints)
// Provides: audit logs, session monitor, login events, incident records,
//           backup status, MFA setup, account access review
// =============================================================================
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json');
require_once __DIR__ . '/auth_helper.php';

$user   = requireApiUser(['ADMIN']);
$method = $_SERVER['REQUEST_METHOD'];
$action = trim((string) ($_GET['action'] ?? $_POST['action'] ?? ''));

if ($method === 'POST') {
    $body   = json_decode(file_get_contents('php://input'), true) ?? [];
    $action = trim((string) ($body['action'] ?? $action));
}

try {
    switch ($action) {

        // ── Audit log viewer ─────────────────────────────────────────────────
        case 'audit_logs':
            $limit  = min((int) ($_GET['limit']  ?? 100), 500);
            $offset = max((int) ($_GET['offset'] ?? 0), 0);
            $search = trim((string) ($_GET['search'] ?? ''));
            $entity = trim((string) ($_GET['entityType'] ?? ''));
            $from   = trim((string) ($_GET['from'] ?? ''));
            $to     = trim((string) ($_GET['to']   ?? ''));

            $sql    = "SELECT * FROM audit_logs WHERE 1=1";
            $params = [];

            if ($search !== '') {
                $sql     .= " AND (action LIKE ? OR username LIKE ? OR entityId LIKE ?)";
                $like     = '%' . $search . '%';
                $params[] = $like; $params[] = $like; $params[] = $like;
            }
            if ($entity !== '') { $sql .= " AND entityType = ?"; $params[] = $entity; }
            if ($from   !== '') { $sql .= " AND createdAt >= ?"; $params[] = $from; }
            if ($to     !== '') { $sql .= " AND createdAt <= ?"; $params[] = $to . ' 23:59:59'; }

            $countSql  = str_replace('SELECT *', 'SELECT COUNT(*)', $sql);
            $countStmt = $pdo->prepare($countSql);
            $countStmt->execute($params);
            $total = (int) $countStmt->fetchColumn();

            $sql    .= " ORDER BY createdAt DESC LIMIT ? OFFSET ?";
            $params[] = $limit;
            $params[] = $offset;
            $stmt   = $pdo->prepare($sql);
            $stmt->execute($params);

            echo json_encode(['logs' => $stmt->fetchAll(), 'total' => $total]);
            break;

        // ── Active session monitor ───────────────────────────────────────────
        case 'sessions':
            $stmt = $pdo->prepare(
                "SELECT s.id, s.userId, u.username, u.role, s.createdAt, s.lastActivityAt,
                        s.expiresAt, s.revokedAt, s.ipAddress, s.userAgent
                 FROM user_sessions s
                 JOIN users u ON u.id = s.userId
                 WHERE s.revokedAt IS NULL AND s.expiresAt > NOW()
                 ORDER BY s.lastActivityAt DESC
                 LIMIT 200"
            );
            $stmt->execute();
            echo json_encode(['sessions' => $stmt->fetchAll()]);
            break;

        // ── Revoke a specific session (force logout) ─────────────────────────
        case 'revoke_session':
            $sessionId = trim((string) ($body['sessionId'] ?? ''));
            if ($sessionId === '') { http_response_code(400); echo json_encode(['error' => 'sessionId required']); break; }
            $pdo->prepare("UPDATE user_sessions SET revokedAt = NOW() WHERE id = ?")
                ->execute([$sessionId]);
            logAuditEvent('REVOKE_SESSION', 'SESSION', $sessionId);
            echo json_encode(['success' => true]);
            break;

        // ── Login event log (failed + successful) ────────────────────────────
        case 'login_events':
            $limit  = min((int) ($_GET['limit']  ?? 100), 500);
            $offset = max((int) ($_GET['offset'] ?? 0), 0);
            $stmt   = $pdo->prepare(
                "SELECT * FROM audit_logs
                 WHERE action IN ('LOGIN','LOGIN_FAILED','LOGOUT','MFA_FAILED','LOCKOUT')
                 ORDER BY createdAt DESC
                 LIMIT ? OFFSET ?"
            );
            $stmt->execute([$limit, $offset]);
            echo json_encode(['events' => $stmt->fetchAll()]);
            break;

        // ── Account access review ────────────────────────────────────────────
        case 'account_review':
            $stmt = $pdo->prepare(
                "SELECT u.id, u.username, u.role, u.accountStatus,
                        u.lastLoginAt, u.lastLoginIp, u.failedLoginAttempts, u.lockedUntil,
                        u.mfaEnabled,
                        (SELECT COUNT(*) FROM user_sessions s
                         WHERE s.userId = u.id AND s.revokedAt IS NULL AND s.expiresAt > NOW()) AS activeSessions
                 FROM users u
                 ORDER BY u.role, u.username"
            );
            $stmt->execute();
            echo json_encode(['accounts' => $stmt->fetchAll()]);
            break;

        // ── Data access history (sensitive entity reads) ─────────────────────
        case 'data_access':
            $entityType = trim((string) ($_GET['entityType'] ?? ''));
            $limit      = min((int) ($_GET['limit']  ?? 100), 500);
            $offset     = max((int) ($_GET['offset'] ?? 0), 0);

            // Sensitive entity types
            $sensitiveTypes = ['GUIDANCE', 'HEALTH', 'STUDENT', 'GRADE', 'ATTENDANCE'];
            $params = [];
            if ($entityType !== '' && in_array($entityType, $sensitiveTypes, true)) {
                $sql      = "SELECT * FROM audit_logs WHERE entityType = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?";
                $params[] = $entityType;
            } else {
                $sql = "SELECT * FROM audit_logs WHERE entityType IN ('GUIDANCE','HEALTH','STUDENT','GRADE','ATTENDANCE') ORDER BY createdAt DESC LIMIT ? OFFSET ?";
            }
            $params[] = $limit;
            $params[] = $offset;
            $stmt     = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode(['records' => $stmt->fetchAll()]);
            break;

        // ── Incident management ───────────────────────────────────────────────
        case 'list_incidents':
            $stmt = $pdo->prepare(
                "SELECT i.*, u.username AS reportedByName
                 FROM security_incidents i
                 LEFT JOIN users u ON u.id = i.reportedBy
                 ORDER BY i.occurredAt DESC
                 LIMIT 200"
            );
            $stmt->execute();
            echo json_encode(['incidents' => $stmt->fetchAll()]);
            break;

        case 'create_incident':
            $title      = trim((string) ($body['title']       ?? ''));
            $type       = trim((string) ($body['type']        ?? 'OTHER'));
            $severity   = trim((string) ($body['severity']    ?? 'LOW'));
            $summary    = trim((string) ($body['summary']     ?? ''));
            $occurredAt = trim((string) ($body['occurredAt']  ?? date('Y-m-d H:i:s')));
            $status     = trim((string) ($body['status']      ?? 'OPEN'));

            if ($title === '' || $summary === '') {
                http_response_code(400);
                echo json_encode(['error' => 'title and summary are required']);
                break;
            }

            $validTypes     = ['UNAUTHORIZED_ACCESS','DATA_BREACH','PHISHING','MALWARE','SYSTEM_FAILURE','POLICY_VIOLATION','OTHER'];
            $validSeverities = ['CRITICAL','HIGH','MEDIUM','LOW'];
            $validStatuses  = ['OPEN','INVESTIGATING','RESOLVED','CLOSED'];

            if (!in_array($type, $validTypes, true)) $type = 'OTHER';
            if (!in_array($severity, $validSeverities, true)) $severity = 'LOW';
            if (!in_array($status, $validStatuses, true)) $status = 'OPEN';

            $id = 'inc-' . bin2hex(random_bytes(8));
            $pdo->prepare(
                "INSERT INTO security_incidents
                 (id, title, type, severity, summary, status, reportedBy, occurredAt, createdAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())"
            )->execute([$id, $title, $type, $severity, $summary, $status, $user['id'], $occurredAt]);

            logAuditEvent('CREATE_INCIDENT', 'SECURITY_INCIDENT', $id, ['title' => $title, 'severity' => $severity]);
            echo json_encode(['success' => true, 'id' => $id]);
            break;

        case 'update_incident':
            $id = trim((string) ($body['id'] ?? ''));
            if ($id === '') { http_response_code(400); echo json_encode(['error' => 'id required']); break; }

            $fields = [];
            $params = [];
            $allowed = ['status','severity','resolution','resolvedAt','assignedTo'];
            foreach ($allowed as $f) {
                if (isset($body[$f])) { $fields[] = "$f = ?"; $params[] = $body[$f]; }
            }
            if (empty($fields)) { http_response_code(400); echo json_encode(['error' => 'Nothing to update']); break; }

            $params[] = $id;
            $pdo->prepare("UPDATE security_incidents SET " . implode(', ', $fields) . ", updatedAt = NOW() WHERE id = ?")
                ->execute($params);
            logAuditEvent('UPDATE_INCIDENT', 'SECURITY_INCIDENT', $id);
            echo json_encode(['success' => true]);
            break;

        // ── Backup status ────────────────────────────────────────────────────
        case 'backup_status':
            $stmt = $pdo->prepare(
                "SELECT * FROM backup_records ORDER BY createdAt DESC LIMIT 50"
            );
            $stmt->execute();
            echo json_encode(['backups' => $stmt->fetchAll()]);
            break;

        case 'record_backup':
            $btype    = trim((string) ($body['type']   ?? 'MANUAL'));
            $bstatus  = trim((string) ($body['status'] ?? 'SUCCESS'));
            $location = trim((string) ($body['location'] ?? ''));
            $sizeKb   = (int) ($body['sizeKb'] ?? 0);
            $notes    = trim((string) ($body['notes']  ?? ''));

            $id = 'bk-' . bin2hex(random_bytes(8));
            $pdo->prepare(
                "INSERT INTO backup_records
                 (id, type, status, location, sizeKb, notes, performedBy, createdAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, NOW())"
            )->execute([$id, $btype, $bstatus, $location, $sizeKb, $notes, $user['id']]);

            logAuditEvent('RECORD_BACKUP', 'BACKUP', $id, ['type' => $btype, 'status' => $bstatus]);
            echo json_encode(['success' => true, 'id' => $id]);
            break;

        // ── MFA setup for current admin user ────────────────────────────────
        case 'mfa_generate_secret':
            // Generate a new TOTP secret for the requesting admin.
            $secret = generateTotpSecret();
            // Store temporarily in a pending column; only activate after verification.
            $pdo->prepare("UPDATE users SET mfaPendingSecret = ? WHERE id = ?")
                ->execute([$secret, $user['id']]);
            $appName    = 'SAIS';
            $otpauthUrl = 'otpauth://totp/' . rawurlencode($appName) . ':' . rawurlencode($user['username'])
                        . '?secret=' . $secret . '&issuer=' . rawurlencode($appName);
            echo json_encode(['secret' => $secret, 'otpauthUrl' => $otpauthUrl]);
            break;

        case 'mfa_verify_and_enable':
            $code = trim((string) ($body['code'] ?? ''));
            $row  = $pdo->prepare("SELECT mfaPendingSecret FROM users WHERE id = ? LIMIT 1");
            $row->execute([$user['id']]);
            $rec  = $row->fetch();
            if (!$rec || empty($rec['mfaPendingSecret'])) {
                http_response_code(400); echo json_encode(['error' => 'No pending MFA setup. Generate a secret first.']); break;
            }
            if (!verifyTotp($rec['mfaPendingSecret'], $code)) {
                http_response_code(400); echo json_encode(['error' => 'Invalid code. Check your authenticator app.']); break;
            }
            $pdo->prepare(
                "UPDATE users SET mfaSecret = mfaPendingSecret, mfaPendingSecret = NULL, mfaEnabled = 1 WHERE id = ?"
            )->execute([$user['id']]);
            logAuditEvent('MFA_ENABLED', 'USER', $user['id']);
            echo json_encode(['success' => true]);
            break;

        case 'mfa_disable':
            $targetUserId = trim((string) ($body['userId'] ?? $user['id']));
            $pdo->prepare("UPDATE users SET mfaSecret = NULL, mfaPendingSecret = NULL, mfaEnabled = 0 WHERE id = ?")
                ->execute([$targetUserId]);
            logAuditEvent('MFA_DISABLED', 'USER', $targetUserId);
            echo json_encode(['success' => true]);
            break;

        // ── Privacy / retention settings ─────────────────────────────────────
        case 'privacy_settings':
            if ($method === 'POST') {
                // Validate and save known privacy config keys
                $allowed = [
                    'privacy_retention_students',
                    'privacy_retention_guidance',
                    'privacy_retention_health',
                    'privacy_retention_audit_logs',
                    'privacy_dpo_name',
                    'privacy_dpo_email',
                    'privacy_notice_url',
                    'privacy_consent_required',
                    'privacy_data_classes',
                ];
                $saved = 0;
                foreach ($allowed as $key) {
                    if (!isset($body[$key])) continue;
                    $val = (string) $body[$key];
                    $pdo->prepare(
                        "INSERT INTO settings (id, setting_key, setting_value, description)
                         VALUES (?, ?, ?, 'Privacy & compliance setting')
                         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = NOW()"
                    )->execute([uniqid('prv'), $key, $val]);
                    $saved++;
                }
                logAuditEvent('UPDATE_PRIVACY_SETTINGS', 'SETTING', null, ['keys_saved' => $saved]);
                echo json_encode(['success' => true, 'saved' => $saved]);
            } else {
                $keys  = ['privacy_retention_students','privacy_retention_guidance','privacy_retention_health',
                          'privacy_retention_audit_logs','privacy_dpo_name','privacy_dpo_email',
                          'privacy_notice_url','privacy_consent_required','privacy_data_classes'];
                $ph    = implode(',', array_fill(0, count($keys), '?'));
                $stmt  = $pdo->prepare("SELECT setting_key, setting_value FROM settings WHERE setting_key IN ($ph)");
                $stmt->execute($keys);
                $rows  = $stmt->fetchAll();
                $out   = [];
                foreach ($rows as $r) $out[$r['setting_key']] = $r['setting_value'];
                echo json_encode(['settings' => $out]);
            }
            break;

        // ── System security overview ─────────────────────────────────────────
        case 'security_overview':
            $overview = [];

            // Count active sessions
            $r = $pdo->query("SELECT COUNT(*) FROM user_sessions WHERE revokedAt IS NULL AND expiresAt > NOW()");
            $overview['activeSessions'] = (int) $r->fetchColumn();

            // Count locked accounts
            $r = $pdo->query("SELECT COUNT(*) FROM users WHERE lockedUntil > NOW()");
            $overview['lockedAccounts'] = (int) $r->fetchColumn();

            // Count failed logins in the last 24 h
            $r = $pdo->query("SELECT COUNT(*) FROM audit_logs WHERE action = 'LOGIN_FAILED' AND createdAt > DATE_SUB(NOW(), INTERVAL 24 HOUR)");
            $overview['failedLoginsLast24h'] = (int) $r->fetchColumn();

            // Count open incidents
            $r = $pdo->query("SELECT COUNT(*) FROM security_incidents WHERE status IN ('OPEN','INVESTIGATING')");
            $overview['openIncidents'] = (int) $r->fetchColumn();

            // Count total users + MFA enabled
            $r = $pdo->query("SELECT COUNT(*) AS total, SUM(mfaEnabled) AS mfaCount FROM users");
            $row = $r->fetch();
            $overview['totalUsers']   = (int) $row['total'];
            $overview['mfaEnabled']   = (int) $row['mfaCount'];

            // Last backup
            $r = $pdo->query("SELECT createdAt, status, type FROM backup_records ORDER BY createdAt DESC LIMIT 1");
            $bk = $r->fetch();
            $overview['lastBackup'] = $bk ?: null;

            echo json_encode(['overview' => $overview]);
            break;

        default:
            http_response_code(400);
            echo json_encode(['error' => 'Unknown action: ' . htmlspecialchars($action)]);
            break;
    }
} catch (Throwable $e) {
    error_log('security.php error: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode(['error' => 'An internal server error occurred']);
}

// ── TOTP helpers (duplicated from auth.php to keep file self-contained) ───────

function generateTotpSecret(int $length = 20): string {
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bytes    = random_bytes($length);
    $secret   = '';
    foreach (str_split($bytes) as $b) {
        $secret .= $alphabet[ord($b) & 31];
    }
    return $secret;
}

function verifyTotp(string $secret, string $code): bool {
    $code = preg_replace('/\D/', '', $code);
    if (strlen($code) !== 6) return false;
    $secretDecoded = base32Decode($secret);
    if ($secretDecoded === false) return false;
    $timeStep  = 30;
    $timestamp = time();
    for ($i = -1; $i <= 1; $i++) {
        $t     = (int) floor(($timestamp + $i * $timeStep) / $timeStep);
        $tPack = pack('N*', 0, $t);
        $hash  = hash_hmac('sha1', $tPack, $secretDecoded, true);
        $off   = ord($hash[strlen($hash) - 1]) & 0x0F;
        $otp   = (
            ((ord($hash[$off])     & 0x7F) << 24) |
            ((ord($hash[$off + 1]) & 0xFF) << 16) |
            ((ord($hash[$off + 2]) & 0xFF) <<  8) |
             (ord($hash[$off + 3]) & 0xFF)
        ) % 1000000;
        if (str_pad((string) $otp, 6, '0', STR_PAD_LEFT) === $code) return true;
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
        $buffer    = ($buffer << 5) | $val;
        $bitsLeft += 5;
        if ($bitsLeft >= 8) {
            $bitsLeft -= 8;
            $output   .= chr(($buffer >> $bitsLeft) & 0xFF);
        }
    }
    return $output;
}
