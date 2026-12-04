<?php
require_once 'api/db.php';

try {
    $pdo->exec("CREATE TABLE IF NOT EXISTS schedules (
        id VARCHAR(50) PRIMARY KEY,
        sectionId VARCHAR(50) NOT NULL,
        subject VARCHAR(100) NOT NULL,
        teacherId VARCHAR(50),
        startTime VARCHAR(20) NOT NULL,
        endTime VARCHAR(20) NOT NULL,
        days TEXT,
        INDEX (sectionId),
        INDEX (teacherId)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8;");
    
    echo "Database tables are ready.";
} catch (PDOException $e) {
    echo "Error creating tables: " . $e->getMessage();
}
?>
