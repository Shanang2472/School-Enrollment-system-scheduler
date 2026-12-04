<?php
require_once 'api/db.php';
try {
    $stmt = $pdo->query("SELECT schoolYear, COUNT(*) as count FROM students GROUP BY schoolYear");
    echo json_encode($stmt->fetchAll(PDO::FETCH_ASSOC), JSON_PRETTY_PRINT);
} catch (Exception $e) {
    echo $e->getMessage();
}
