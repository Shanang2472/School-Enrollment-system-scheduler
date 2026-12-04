<?php
require_once 'api/db.php';

try {
    echo "Starting migration...\n";

    // 1. Add schoolYear to sections
    $pdo->exec("ALTER TABLE sections ADD COLUMN IF NOT EXISTS schoolYear VARCHAR(20) DEFAULT '2024-2025' AFTER gradeLevel");
    echo "Added schoolYear to sections.\n";

    // 2. Add schoolYear to students
    $pdo->exec("ALTER TABLE students ADD COLUMN IF NOT EXISTS schoolYear VARCHAR(20) DEFAULT '2024-2025' AFTER gradeLevel");
    echo "Added schoolYear to students.\n";

    // 3. Add schoolYear to schedules
    $pdo->exec("ALTER TABLE schedules ADD COLUMN IF NOT EXISTS schoolYear VARCHAR(20) DEFAULT '2024-2025' AFTER teacherId");
    echo "Added schoolYear to schedules.\n";

    // 4. Update student UNIQUE constraint
    // First, check if the old unique index exists
    $stmt = $pdo->query("SHOW INDEX FROM students WHERE Key_name = 'lrn'");
    if ($stmt->fetch()) {
        $pdo->exec("ALTER TABLE students DROP INDEX lrn");
        echo "Dropped old UNIQUE(lrn) constraint.\n";
    }
    
    // Add new UNIQUE constraint (lrn, schoolYear)
    $stmt = $pdo->query("SHOW INDEX FROM students WHERE Key_name = 'unique_lrn_year'");
    if (!$stmt->fetch()) {
        $pdo->exec("ALTER TABLE students ADD UNIQUE KEY unique_lrn_year (lrn, schoolYear)");
        echo "Added UNIQUE(lrn, schoolYear) constraint.\n";
    }

    // 5. Ensure current_school_year exists in settings
    $stmt = $pdo->prepare("SELECT * FROM settings WHERE setting_key = 'current_school_year'");
    $stmt->execute();
    if (!$stmt->fetch()) {
        $id = uniqid('sys');
        $stmt = $pdo->prepare("INSERT INTO settings (id, setting_key, setting_value, description) VALUES (?, 'current_school_year', '2024-2025', 'The active academic year for the system')");
        $stmt->execute([$id]);
        echo "Added current_school_year setting.\n";
    }

    echo "Migration completed successfully!\n";

} catch (PDOException $e) {
    echo "Migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
