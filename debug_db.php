<?php
require_once 'api/db.php';

header('Content-Type: text/plain');

try {
    echo "--- TABLES ---\n";
    $stmt = $pdo->query("SHOW TABLES");
    while ($row = $stmt->fetch(PDO::FETCH_NUM)) {
        echo $row[0] . "\n";
    }

    echo "\n--- SCHEDULES STRUCTURE ---\n";
    $stmt = $pdo->query("DESCRIBE schedules");
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        print_r($row);
    }

    echo "\n--- SCHEDULES DATA (LIMIT 5) ---\n";
    $stmt = $pdo->query("SELECT * FROM schedules LIMIT 5");
    while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
        print_r($row);
    }
} catch (Exception $e) {
    echo "Error: " . $e->getMessage();
}
?>
