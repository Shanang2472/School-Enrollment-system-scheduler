<?php
// =============================================================================
// db.php — PDO connection
// Credentials are read from bootstrap constants (loaded from .env.local).
// Never hard-code credentials here.
// =============================================================================

// bootstrap.php is idempotent; safe to call more than once.
if (!defined('DB_HOST')) {
    require_once __DIR__ . '/bootstrap.php';
}

try {
    $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ]);
} catch (PDOException $e) {
    header('Content-Type: application/json');
    http_response_code(500);
    // Do not expose the DSN or driver message to the client.
    echo json_encode(['error' => 'Database connection failed']);
    error_log('DB connection error: ' . $e->getMessage());
    exit();
}
