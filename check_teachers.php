<?php
require_once 'api/db.php';
$ids = ['t69f62b2e557ff', 't69f62b2e3f422', 't69f62b32db872', 't69f62b2e96c0c', 't69f62b310edf8', 't69f62b316dfb2', 't69f62b2f4d5ce', 't69f62b2eb1ae6', 't69f62b2f12048', 't69f62b2eef238', 't69f62b2df2e95', 't69f62b30587fd', 't69f62b2d3cc15', 't69f62b30aecc5', 't69f62b2cd9f08', 't69f62b3180e40', 't69f62b32c754f', 't69f62b2d9ecc8', 't69f62b332c3eb', 't69f62b3234289', 't69f62b2f6501a', 't69f62b2fb72dd', 't69f62b333b6dc', 't69f62b3001d02', 't69f62b322077a', 't69f62b3274d29'];
try {
    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $pdo->prepare("SELECT id FROM teachers WHERE id IN ($placeholders)");
    $stmt->execute($ids);
    $found = $stmt->fetchAll(PDO::FETCH_COLUMN);
    echo json_encode($found);
} catch (Exception $e) {
    echo $e->getMessage();
}
