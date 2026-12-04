<?php
require_once 'api/db.php';

function sf1ColumnExists($pdo, $table, $column) {
    $stmt = $pdo->prepare(
        "SELECT COUNT(*) FROM information_schema.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?"
    );
    $stmt->execute([$table, $column]);
    return (int)$stmt->fetchColumn() > 0;
}

function sf1AddColumnIfMissing($pdo, $table, $column, $definition) {
    if (!sf1ColumnExists($pdo, $table, $column)) {
        $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$column` $definition");
        echo "Added $table.$column\n";
    }
}

try {
    sf1AddColumnIfMissing($pdo, 'students', 'motherTongue', 'VARCHAR(100) NULL AFTER citizenship');
    sf1AddColumnIfMissing($pdo, 'students', 'ipGroup', 'VARCHAR(100) NULL AFTER motherTongue');
    sf1AddColumnIfMissing($pdo, 'students', 'religion', 'VARCHAR(100) NULL AFTER ipGroup');
    sf1AddColumnIfMissing($pdo, 'students', 'addressStreet', 'VARCHAR(255) NULL AFTER address');
    sf1AddColumnIfMissing($pdo, 'students', 'addressBarangay', 'VARCHAR(150) NULL AFTER addressStreet');
    sf1AddColumnIfMissing($pdo, 'students', 'addressCity', 'VARCHAR(150) NULL AFTER addressBarangay');
    sf1AddColumnIfMissing($pdo, 'students', 'addressProvince', 'VARCHAR(150) NULL AFTER addressCity');
    sf1AddColumnIfMissing($pdo, 'students', 'sf1Remarks', 'VARCHAR(255) NULL');

    echo "SF1 migration completed successfully.\n";
} catch (Throwable $e) {
    http_response_code(500);
    echo "SF1 migration failed: " . $e->getMessage() . "\n";
    exit(1);
}
