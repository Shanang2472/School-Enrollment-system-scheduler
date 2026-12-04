<?php
require_once 'api/db.php';
try {
    $stmt = $pdo->prepare("SELECT lrn, firstName, lastName, id FROM students WHERE schoolYear = ?");
    $stmt->execute(['2025-2026']);
    echo json_encode($stmt->fetchAll(PDO::FETCH_ASSOC), JSON_PRETTY_PRINT);
} catch (Exception $e) {
    echo $e->getMessage();
}
