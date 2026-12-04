<?php
require_once 'api/db.php';

try {
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `sf2_attendance_records` (
            `id` VARCHAR(100) NOT NULL PRIMARY KEY,
            `schoolYear` VARCHAR(32) NOT NULL,
            `sectionId` VARCHAR(100) NOT NULL,
            `monthKey` VARCHAR(16) NOT NULL,
            `studentId` VARCHAR(100) NOT NULL,
            `dailyCodes` LONGTEXT NULL,
            `remarks` VARCHAR(255) NULL,
            `updatedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_sf2_row` (`schoolYear`, `sectionId`, `monthKey`, `studentId`),
            INDEX `idx_sf2_sec_month` (`schoolYear`, `sectionId`, `monthKey`),
            INDEX `idx_sf2_student` (`studentId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `sf2_month_configs` (
            `id` VARCHAR(100) NOT NULL PRIMARY KEY,
            `schoolYear` VARCHAR(32) NOT NULL,
            `sectionId` VARCHAR(100) NOT NULL,
            `monthKey` VARCHAR(16) NOT NULL,
            `schoolDays` LONGTEXT NULL,
            `overrides` LONGTEXT NULL,
            `updatedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_sf2_cfg` (`schoolYear`, `sectionId`, `monthKey`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );

    echo "SF2 migration completed successfully.\n";
} catch (Throwable $e) {
    http_response_code(500);
    echo "SF2 migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
