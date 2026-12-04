<?php
require_once 'api/db.php';
try {
    $stmt = $pdo->query("DESCRIBE sections");
    $columns = $stmt->fetchAll(PDO::FETCH_ASSOC);
    echo json_encode($columns, JSON_PRETTY_PRINT);
} catch (Exception $e) {
    echo $e->getMessage();
}
?>
