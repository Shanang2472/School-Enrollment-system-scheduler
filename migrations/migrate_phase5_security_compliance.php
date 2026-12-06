<?php
// =============================================================================
// migrate_phase5_security_compliance.php
// Security & Compliance schema additions
// Run once: http://localhost/School%20Enrollment%20system%20scheduler/migrations/migrate_phase5_security_compliance.php
// =============================================================================

require_once dirname(__DIR__) . '/api/bootstrap.php';
require_once dirname(__DIR__) . '/api/db.php';

header('Content-Type: text/plain; charset=utf-8');

$steps  = [];
$errors = [];

function run(PDO $pdo, string $label, string $sql): void {
    global $steps, $errors;
    try {
        $pdo->exec($sql);
        $steps[] = "  ✓ $label";
    } catch (PDOException $e) {
        // Error 1060 = duplicate column; 1061 = duplicate index; 1050 = table exists — safe to skip.
        if (in_array($e->errorInfo[1], [1060, 1061, 1050, 1091], true)) {
            $steps[] = "  ~ $label (already exists, skipped)";
        } else {
            $errors[] = "  ✗ $label — " . $e->getMessage();
        }
    }
}

echo "=== Phase 5: Security & Compliance Migration ===\n\n";

// ── login_rate_limits ─────────────────────────────────────────────────────────
run($pdo, 'Create login_rate_limits', "
    CREATE TABLE IF NOT EXISTS login_rate_limits (
        ipAddress    VARCHAR(45)  NOT NULL PRIMARY KEY,
        attempts     INT          NOT NULL DEFAULT 1,
        windowStart  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_window (windowStart)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
");

// ── security_incidents ────────────────────────────────────────────────────────
run($pdo, 'Create security_incidents', "
    CREATE TABLE IF NOT EXISTS security_incidents (
        id           VARCHAR(50)   NOT NULL PRIMARY KEY,
        title        VARCHAR(255)  NOT NULL,
        type         ENUM('UNAUTHORIZED_ACCESS','DATA_BREACH','PHISHING','MALWARE',
                         'SYSTEM_FAILURE','POLICY_VIOLATION','OTHER')
                     NOT NULL DEFAULT 'OTHER',
        severity     ENUM('CRITICAL','HIGH','MEDIUM','LOW') NOT NULL DEFAULT 'LOW',
        summary      TEXT          NOT NULL,
        status       ENUM('OPEN','INVESTIGATING','RESOLVED','CLOSED') NOT NULL DEFAULT 'OPEN',
        reportedBy   VARCHAR(50)   NULL,
        assignedTo   VARCHAR(50)   NULL,
        resolution   TEXT          NULL,
        occurredAt   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
        resolvedAt   DATETIME      NULL,
        createdAt    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updatedAt    DATETIME      NULL ON UPDATE CURRENT_TIMESTAMP,
        KEY idx_status   (status),
        KEY idx_severity (severity),
        KEY idx_occurred (occurredAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
");

// ── backup_records ────────────────────────────────────────────────────────────
run($pdo, 'Create backup_records', "
    CREATE TABLE IF NOT EXISTS backup_records (
        id          VARCHAR(50)  NOT NULL PRIMARY KEY,
        type        ENUM('AUTOMATIC','MANUAL','PRE_MIGRATION') NOT NULL DEFAULT 'MANUAL',
        status      ENUM('SUCCESS','FAILED','PARTIAL') NOT NULL DEFAULT 'SUCCESS',
        location    VARCHAR(500) NULL COMMENT 'File path or remote location description',
        sizeKb      BIGINT       NULL,
        notes       TEXT         NULL,
        performedBy VARCHAR(50)  NULL,
        createdAt   DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
        KEY idx_created (createdAt)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
");

// ── Add MFA columns to users ──────────────────────────────────────────────────
run($pdo, 'Add mfaEnabled to users',       "ALTER TABLE users ADD COLUMN mfaEnabled       TINYINT(1)    NOT NULL DEFAULT 0 AFTER role");
run($pdo, 'Add mfaSecret to users',        "ALTER TABLE users ADD COLUMN mfaSecret        VARCHAR(100)  NULL AFTER mfaEnabled");
run($pdo, 'Add mfaPendingSecret to users', "ALTER TABLE users ADD COLUMN mfaPendingSecret VARCHAR(100)  NULL AFTER mfaSecret");

// ── Add userAgent to user_sessions (may already exist from Phase 1) ───────────
run($pdo, 'Add userAgent to user_sessions', "ALTER TABLE user_sessions ADD COLUMN userAgent VARCHAR(500) NULL AFTER ipAddress");

// ── Harden audit_logs: add index on action+createdAt for fast security queries
run($pdo, 'Add audit action+created index', "ALTER TABLE audit_logs ADD INDEX idx_action_created (action, createdAt)");
run($pdo, 'Add audit entityType index',     "ALTER TABLE audit_logs ADD INDEX idx_entity_type (entityType)");

// ── privacy / retention settings rows (defaults) ─────────────────────────────
$privacyDefaults = [
    ['privacy_dpo_name',               '',           'Data Protection Officer full name'],
    ['privacy_dpo_email',              '',           'Data Protection Officer email address'],
    ['privacy_retention_students',     '10 years',   'Retention period for student learner records'],
    ['privacy_retention_guidance',     '7 years',    'Retention period for guidance/counseling records'],
    ['privacy_retention_health',       '7 years',    'Retention period for health/clinic records'],
    ['privacy_retention_audit_logs',   '3 years',    'Retention period for system audit logs'],
    ['privacy_notice_url',             '',           'URL to the system privacy notice / data processing agreement'],
    ['privacy_consent_required',       '0',          '1 = show consent prompt on first portal login'],
    ['privacy_data_classes',           'personal_information,sensitive_personal_information,public_information',
                                                     'Comma-separated data classification labels in use'],
];

foreach ($privacyDefaults as [$key, $val, $desc]) {
    try {
        $pdo->prepare(
            "INSERT IGNORE INTO settings (id, setting_key, setting_value, description) VALUES (?, ?, ?, ?)"
        )->execute([uniqid('prv'), $key, $val, $desc]);
        $steps[] = "  ✓ Privacy default: $key";
    } catch (PDOException $e) {
        $errors[] = "  ✗ Privacy default $key — " . $e->getMessage();
    }
}

// ── Summary ───────────────────────────────────────────────────────────────────
echo "Steps:\n";
foreach ($steps  as $s) echo $s . "\n";

if ($errors) {
    echo "\nErrors:\n";
    foreach ($errors as $e) echo $e . "\n";
    echo "\nMigration completed with errors. Review above.\n";
} else {
    echo "\nMigration completed successfully.\n";
}

echo "\nReminder: Back up your database before running migrations in production.\n";
