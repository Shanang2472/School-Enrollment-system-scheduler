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
    addColumnIfMissing($pdo, 'students', 'middleName', 'VARCHAR(50) NULL AFTER firstName');
    addColumnIfMissing($pdo, 'students', 'nameExtension', 'VARCHAR(20) NULL AFTER lastName');
    addColumnIfMissing($pdo, 'students', 'dateOfBirth', 'DATE NULL');
    addColumnIfMissing($pdo, 'students', 'placeOfBirth', 'VARCHAR(255) NULL');
    addColumnIfMissing($pdo, 'students', 'citizenship', 'VARCHAR(100) NULL');
    addColumnIfMissing($pdo, 'students', 'address', 'TEXT NULL');
    addColumnIfMissing($pdo, 'students', 'contactNumber', 'VARCHAR(50) NULL');
    addColumnIfMissing($pdo, 'students', 'email', 'VARCHAR(255) NULL');
    addColumnIfMissing($pdo, 'students', 'previousSchool', 'VARCHAR(255) NULL');
    addColumnIfMissing($pdo, 'students', 'previousGrade', 'VARCHAR(50) NULL');

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `student_family` (
            `studentId` VARCHAR(50) NOT NULL PRIMARY KEY,
            `fatherName` VARCHAR(255) NULL,
            `fatherContact` VARCHAR(50) NULL,
            `motherName` VARCHAR(255) NULL,
            `motherContact` VARCHAR(50) NULL,
            `guardianName` VARCHAR(255) NULL,
            `guardianRelationship` VARCHAR(100) NULL,
            `guardianContact` VARCHAR(50) NULL,
            `guardianAddress` TEXT NULL,
            `emergencyContactName` VARCHAR(255) NULL,
            `emergencyContactNumber` VARCHAR(50) NULL,
            `emergencyRelationship` VARCHAR(100) NULL,
            `updatedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `student_documents` (
            `id` VARCHAR(50) NOT NULL PRIMARY KEY,
            `studentId` VARCHAR(50) NOT NULL,
            `documentType` VARCHAR(100) NOT NULL,
            `fileName` VARCHAR(255) NULL,
            `filePath` VARCHAR(255) NULL,
            `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            `remarks` TEXT NULL,
            `uploadedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_student_documents_student` (`studentId`),
            INDEX `idx_student_documents_status` (`status`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `enrollment_requirements` (
            `id` VARCHAR(50) NOT NULL PRIMARY KEY,
            `name` VARCHAR(100) NOT NULL,
            `gradeLevel` VARCHAR(50) NULL,
            `isRequired` TINYINT(1) NOT NULL DEFAULT 1,
            `isActive` TINYINT(1) NOT NULL DEFAULT 1,
            `sortOrder` INT UNSIGNED NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `enrollment_applications` (
            `id` VARCHAR(50) NOT NULL PRIMARY KEY,
            `studentId` VARCHAR(50) NULL,
            `lrn` VARCHAR(20) NOT NULL,
            `firstName` VARCHAR(50) NOT NULL,
            `middleName` VARCHAR(50) NULL,
            `lastName` VARCHAR(50) NOT NULL,
            `nameExtension` VARCHAR(20) NULL,
            `gender` VARCHAR(10) NOT NULL,
            `gradeLevel` VARCHAR(50) NOT NULL,
            `schoolYear` VARCHAR(20) NOT NULL,
            `enrollmentType` VARCHAR(30) NOT NULL DEFAULT 'NEW',
            `status` VARCHAR(20) NOT NULL DEFAULT 'APPLICATION',
            `applicationData` LONGTEXT NULL,
            `submittedAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            `reviewedBy` VARCHAR(50) NULL,
            `reviewedAt` DATETIME NULL,
            `reviewNotes` TEXT NULL,
            INDEX `idx_enrollment_applications_year` (`schoolYear`),
            INDEX `idx_enrollment_applications_status` (`status`),
            INDEX `idx_enrollment_applications_lrn` (`lrn`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `enrollment_history` (
            `id` VARCHAR(50) NOT NULL PRIMARY KEY,
            `studentId` VARCHAR(50) NOT NULL,
            `schoolYear` VARCHAR(20) NOT NULL,
            `gradeLevel` VARCHAR(50) NOT NULL,
            `sectionId` VARCHAR(50) NULL,
            `status` VARCHAR(20) NOT NULL DEFAULT 'ENROLLED',
            `enrolledAt` DATE NOT NULL,
            `previousSchool` VARCHAR(255) NULL,
            `remarks` TEXT NULL,
            `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_enrollment_history_student` (`studentId`),
            INDEX `idx_enrollment_history_year` (`schoolYear`),
            UNIQUE KEY `unique_student_year_enrollment` (`studentId`, `schoolYear`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `student_transfers` (
            `id` VARCHAR(50) NOT NULL PRIMARY KEY,
            `studentId` VARCHAR(50) NOT NULL,
            `transferDate` DATE NOT NULL,
            `transferType` VARCHAR(20) NOT NULL,
            `fromSchool` VARCHAR(255) NULL,
            `toSchool` VARCHAR(255) NULL,
            `reason` TEXT NULL,
            `remarks` TEXT NULL,
            `status` VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_student_transfers_student` (`studentId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS `student_withdrawals` (
            `id` VARCHAR(50) NOT NULL PRIMARY KEY,
            `studentId` VARCHAR(50) NOT NULL,
            `withdrawalDate` DATE NOT NULL,
            `reason` VARCHAR(255) NOT NULL,
            `remarks` TEXT NULL,
            `status` VARCHAR(20) NOT NULL DEFAULT 'RECORDED',
            `createdAt` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX `idx_student_withdrawals_student` (`studentId`)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci"
    );

    $pdo->exec(
        "INSERT IGNORE INTO enrollment_requirements (id, name, gradeLevel, isRequired, isActive, sortOrder)
         VALUES
         ('req-birth-certificate', 'Birth Certificate', NULL, 1, 1, 10),
         ('req-report-card', 'Report Card / SF9', NULL, 1, 1, 20),
         ('req-good-moral', 'Certificate of Good Moral Character', NULL, 0, 1, 30),
         ('req-photo', '2x2 ID Photo', NULL, 1, 1, 40),
         ('req-enrollment-form', 'Enrollment Form', NULL, 1, 1, 50)"
    );

    $stmt = $pdo->query("SHOW INDEX FROM students WHERE Key_name = 'lrn'");
    if (!$stmt->fetch()) {
        $stmt = $pdo->query("SHOW INDEX FROM students WHERE Key_name = 'unique_lrn_year'");
        if (!$stmt->fetch()) {
            $pdo->exec("ALTER TABLE students ADD UNIQUE KEY unique_lrn_year (lrn, schoolYear)");
        }
    }

    echo "Phase 2 enrollment migration completed successfully.\n";
} catch (Throwable $e) {
    http_response_code(500);
    echo "Migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
