<?php
require_once 'api/db.php';
$stmt = $pdo->prepare("INSERT INTO settings (id, setting_key, setting_value, description) VALUES ('sys12', 'system_available_years', '2024-2025,2025-2026,2026-2027,2027-2028', 'Available school years (comma-separated)') ON DUPLICATE KEY UPDATE setting_key=setting_key");
$stmt->execute();
echo "Setting added";
