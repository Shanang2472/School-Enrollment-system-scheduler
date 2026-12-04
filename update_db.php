<?php
require_once 'api/db.php';

try {
    echo "Starting database update...<br>";
    
    // 1. Make teacherId nullable in the database
    // We use CHANGE to ensure strict nullability and compatible types
    $pdo->exec("ALTER TABLE schedules MODIFY teacherId VARCHAR(50) NULL");
    echo "✓ teacherId is now nullable.<br>";

    // 2. Ensure startTime and endTime are VARCHAR for flexibility during import
    // MySQL TIME type is very strict and can cause 500 errors if format is slightly off
    $pdo->exec("ALTER TABLE schedules MODIFY startTime VARCHAR(50) NOT NULL");
    $pdo->exec("ALTER TABLE schedules MODIFY endTime VARCHAR(50) NOT NULL");
    echo "✓ Time columns converted to VARCHAR for robustness.<br>";
    
    // 3. Ensure days column is TEXT
    $pdo->exec("ALTER TABLE schedules MODIFY days TEXT");
    echo "✓ days column updated.<br>";

    echo "<b>Database updated successfully!</b> You can now save schedules without errors.";
} catch (PDOException $e) {
    echo "Error updating database: " . $e->getMessage();
}
?>
