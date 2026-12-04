<?php
require_once 'api/db.php';

function columnExists($pdo, $table, $column) {
    $stmt = $pdo->prepare(
        "SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?"
    );
    $stmt->execute([$table, $column]);
    return (int)$stmt->fetchColumn() > 0;
}

function addColumnIfMissing($pdo, $table, $column, $definition) {
    if (!columnExists($pdo, $table, $column)) {
        $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
        echo "Added $table.$column\n";
    }
}

try {
    addColumnIfMissing($pdo, 'users', 'accountStatus', "VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'");
    addColumnIfMissing($pdo, 'users', 'failedLoginAttempts', 'INT UNSIGNED NOT NULL DEFAULT 0');
    addColumnIfMissing($pdo, 'users', 'lockedUntil', 'DATETIME NULL');
    addColumnIfMissing($pdo, 'users', 'lastLoginAt', 'DATETIME NULL');
    addColumnIfMissing($pdo, 'users', 'lastLoginIp', 'VARCHAR(45) NULL');
    addColumnIfMissing($pdo, 'users', 'passwordResetTokenHash', 'CHAR(64) NULL');
    addColumnIfMissing($pdo, 'users', 'passwordResetExpiresAt', 'DATETIME NULL');

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `user_sessions` (
            `id` VARCHAR(64) NOT NULL PRIMARY KEY,
            `userId` VARCHAR(50) NOT NULL,
            `expiresAt` DATETIME NOT NULL,
            `revokedAt` DATETIME NULL,
            `lastActivityAt` DATETIME NOT NULL,
            `ipAddress` VARCHAR(45) NULL,
            `userAgent` VARCHAR(255) NULL,
            `createdAt` DATETIME NOT NULL,
            INDEX `idx_user_sessions_user` (`userId`),
            INDEX `idx_user_sessions_expiry` (`expiresAt`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `audit_logs` (
            `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            `userId` VARCHAR(50) NULL,
            `username` VARCHAR(50) NULL,
            `action` VARCHAR(100) NOT NULL,
            `entityType` VARCHAR(100) NULL,
            `entityId` VARCHAR(100) NULL,
            `details` LONGTEXT NULL,
            `ipAddress` VARCHAR(45) NULL,
            `createdAt` DATETIME NOT NULL,
            INDEX `idx_audit_logs_user` (`userId`),
            INDEX `idx_audit_logs_action` (`action`),
            INDEX `idx_audit_logs_created` (`createdAt`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `sf5_imports` (
            `id` INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            `filename` VARCHAR(255) NOT NULL,
            `gradeLevel` VARCHAR(50) NOT NULL,
            `section` VARCHAR(100) NOT NULL,
            `schoolYear` VARCHAR(20) NOT NULL,
            `data` LONGTEXT NOT NULL,
            `importDate` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_sf5_imports_year` (`schoolYear`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "DELETE FROM user_sessions
         WHERE expiresAt <= NOW() OR revokedAt IS NOT NULL"
    );

    echo "Phase 1 security migration completed successfully.\n";
} catch (Throwable $e) {
    http_response_code(500);
    echo "Migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
