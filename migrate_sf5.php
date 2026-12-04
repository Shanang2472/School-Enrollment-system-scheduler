<?php
require_once 'api/db.php';

try {
    // Enable CLI friendliness: detect if running in CLI or browser
    $is_cli = (php_sapi_name() === 'cli');
    $br = $is_cli ? "\n" : "<br>";
    $bold_start = $is_cli ? "" : "<b>";
    $bold_end = $is_cli ? "" : "</b>";

    echo "Starting SF5 Integration database update..." . $br;
    
    // 1. Create sf5_imports table if it doesn't exist
    $pdo->exec("CREATE TABLE IF NOT EXISTS `sf5_imports` (
      `id` INT AUTO_INCREMENT PRIMARY KEY,
      `filename` VARCHAR(255) NOT NULL,
      `gradeLevel` VARCHAR(50) NOT NULL,
      `section` VARCHAR(100) NOT NULL,
      `schoolYear` VARCHAR(20) NOT NULL,
      `data` LONGTEXT NOT NULL,
      `importDate` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;");
    echo "✓ sf5_imports table created/verified." . $br;

    // Helper function to add column if it does not exist
    function addColumnIfNotExists($pdo, $table, $column, $definition, $br) {
        $stmt = $pdo->query("SHOW COLUMNS FROM `$table` LIKE '$column'");
        if (!$stmt->fetch()) {
            $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
            echo "✓ Column `$column` added to `$table` table." . $br;
        } else {
            echo "i Column `$column` already exists in `$table` table." . $br;
        }
    }

    // 2. Add columns to students table if they don't exist
    addColumnIfNotExists($pdo, 'students', 'previousSection', 'VARCHAR(100) NULL AFTER sectionId', $br);
    addColumnIfNotExists($pdo, 'students', 'generalAverage', 'DECIMAL(5, 2) NULL AFTER enrolledAt', $br);
    addColumnIfNotExists($pdo, 'students', 'actionTaken', 'VARCHAR(50) NULL AFTER generalAverage', $br);
    addColumnIfNotExists($pdo, 'students', 'didNotMeetExpectations', 'TEXT NULL AFTER actionTaken', $br);
    addColumnIfNotExists($pdo, 'students', 'kinderStandardScore', 'INT NULL AFTER didNotMeetExpectations', $br);
    addColumnIfNotExists($pdo, 'students', 'kinderInterpretation', 'VARCHAR(255) NULL AFTER kinderStandardScore', $br);
    addColumnIfNotExists($pdo, 'students', 'kinderAppraisal', 'VARCHAR(255) NULL AFTER kinderInterpretation', $br);
    addColumnIfNotExists($pdo, 'students', 'enrollmentStatus', 'VARCHAR(20) DEFAULT \'ENROLLED\' AFTER kinderAppraisal', $br);
    addColumnIfNotExists($pdo, 'students', 'importBatch', 'VARCHAR(255) NULL AFTER enrollmentStatus', $br);

    echo $bold_start . "Database updated successfully!" . $bold_end . " You can now use the new SF5 features." . $br;
} catch (PDOException $e) {
    echo "Error updating database: " . $e->getMessage() . $br;
}
?>
