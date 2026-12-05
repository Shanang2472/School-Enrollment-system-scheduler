<?php
require_once 'api/db.php';

try {
    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `grade_components` (
            `id` VARCHAR(100) NOT NULL PRIMARY KEY,
            `schoolYear` VARCHAR(32) NOT NULL,
            `sectionId` VARCHAR(100) NOT NULL,
            `subjectId` VARCHAR(100) NOT NULL,
            `quarter` TINYINT NOT NULL,
            `name` VARCHAR(100) NOT NULL,
            `maxScore` DECIMAL(8,2) NOT NULL DEFAULT 100,
            `weight` DECIMAL(5,2) NOT NULL DEFAULT 0,
            `sortOrder` INT NOT NULL DEFAULT 0,
            `createdAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_grade_component` (`schoolYear`, `sectionId`, `subjectId`, `quarter`, `name`),
            INDEX `idx_grade_component_lookup` (`schoolYear`, `sectionId`, `subjectId`, `quarter`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `student_grades` (
            `id` VARCHAR(100) NOT NULL PRIMARY KEY,
            `schoolYear` VARCHAR(32) NOT NULL,
            `sectionId` VARCHAR(100) NOT NULL,
            `subjectId` VARCHAR(100) NOT NULL,
            `studentId` VARCHAR(100) NOT NULL,
            `quarter` TINYINT NOT NULL,
            `componentScores` LONGTEXT NULL,
            `quarterGrade` DECIMAL(5,2) NULL,
            `remarks` VARCHAR(255) NULL,
            `updatedBy` VARCHAR(100) NULL,
            `updatedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_student_grade` (`schoolYear`, `sectionId`, `subjectId`, `studentId`, `quarter`),
            INDEX `idx_student_grade_lookup` (`schoolYear`, `sectionId`, `subjectId`, `quarter`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `grade_period_locks` (
            `id` VARCHAR(100) NOT NULL PRIMARY KEY,
            `schoolYear` VARCHAR(32) NOT NULL,
            `sectionId` VARCHAR(100) NOT NULL,
            `subjectId` VARCHAR(100) NOT NULL,
            `quarter` TINYINT NOT NULL,
            `status` ENUM('OPEN', 'LOCKED', 'APPROVED') NOT NULL DEFAULT 'OPEN',
            `lockedBy` VARCHAR(100) NULL,
            `lockedAt` TIMESTAMP NULL,
            `approvedBy` VARCHAR(100) NULL,
            `approvedAt` TIMESTAMP NULL,
            UNIQUE KEY `uniq_grade_period` (`schoolYear`, `sectionId`, `subjectId`, `quarter`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `promotion_history` (
            `id` VARCHAR(100) NOT NULL PRIMARY KEY,
            `schoolYear` VARCHAR(32) NOT NULL,
            `studentId` VARCHAR(100) NOT NULL,
            `fromGradeLevel` VARCHAR(50) NULL,
            `toGradeLevel` VARCHAR(50) NULL,
            `sectionId` VARCHAR(100) NULL,
            `decision` ENUM('PROMOTED', 'RETAINED', 'COMPLETED', 'TRANSFERRED') NOT NULL,
            `generalAverage` DECIMAL(5,2) NULL,
            `remarks` VARCHAR(255) NULL,
            `approvedBy` VARCHAR(100) NULL,
            `approvedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE KEY `uniq_promotion_history` (`schoolYear`, `studentId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4"
    );

    echo "Phase 4 grade migration completed successfully.\n";
} catch (Throwable $e) {
    http_response_code(500);
    echo "Phase 4 grade migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
