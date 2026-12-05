<?php
require_once 'api/db.php';

function columnExistsPortal($pdo, $table, $column) {
    $stmt = $pdo->prepare(
        "SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?"
    );
    $stmt->execute([$table, $column]);
    return (int)$stmt->fetchColumn() > 0;
}

try {
    $pdo->exec(
        "ALTER TABLE users MODIFY role ENUM('ADMIN','ADVISER','PRINCIPAL','TEACHER','STUDENT') NOT NULL"
    );

    if (!columnExistsPortal($pdo, 'users', 'linkedEntityType')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN linkedEntityType VARCHAR(20) NULL");
    }
    if (!columnExistsPortal($pdo, 'users', 'linkedEntityId')) {
        $pdo->exec("ALTER TABLE users ADD COLUMN linkedEntityId VARCHAR(100) NULL");
    }

    $index = $pdo->query("SHOW INDEX FROM users WHERE Key_name = 'idx_users_linked_entity'")->fetch();
    if (!$index) {
        $pdo->exec(
            "CREATE INDEX idx_users_linked_entity ON users (linkedEntityType, linkedEntityId)"
        );
    }

    echo "Portal account migration completed successfully.\n";
} catch (Throwable $e) {
    if (strpos($e->getMessage(), 'Duplicate key name') !== false) {
        echo "Portal account migration already complete.\n";
        exit(0);
    }
    http_response_code(500);
    echo "Portal account migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
