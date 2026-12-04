<?php
require_once 'api/db.php';
try {
    $stmt = $pdo->query("SELECT schoolYear, COUNT(*) as count FROM sections GROUP BY schoolYear");
    $counts = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($counts, JSON_PRETTY_PRINT);
} catch (Exception $e) {
    echo $e->getMessage();
}
