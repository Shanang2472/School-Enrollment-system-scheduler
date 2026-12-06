<?php
// =============================================================================
// bootstrap.php — loaded by every API endpoint before any output
// Handles: environment loading, DB credentials, CORS headers, security headers
// =============================================================================

// ── 1. Load environment file ─────────────────────────────────────────────────
// Try C:\xampp\.env.local first, then levels above the web root.
$_bootstrapEnvCandidates = [
    'C:\\xampp\\.env.local',
    dirname(__DIR__, 3) . DIRECTORY_SEPARATOR . '.env.local',
    dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . '.env.local',
];
foreach ($_bootstrapEnvCandidates as $_bootstrapEnvFile) {
    if (file_exists($_bootstrapEnvFile)) {
        foreach (file($_bootstrapEnvFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) as $_line) {
            $_line = trim($_line);
            if ($_line === '' || $_line[0] === '#' || strpos($_line, '=') === false) continue;
            [$_key, $_val] = explode('=', $_line, 2);
            $_key = trim($_key); $_val = trim($_val);
            if (!array_key_exists($_key, $_ENV)) {
                $_ENV[$_key] = $_val;
                putenv("$_key=$_val");
            }
        }
        break;
    }
}
unset($_bootstrapEnvCandidates, $_bootstrapEnvFile, $_line, $_key, $_val);

// ── 2. Database credentials (env → fallback for local XAMPP dev) ─────────────
if (!defined('DB_HOST')) define('DB_HOST', $_ENV['DB_HOST'] ?? getenv('DB_HOST') ?: 'localhost');
if (!defined('DB_NAME')) define('DB_NAME', $_ENV['DB_NAME'] ?? getenv('DB_NAME') ?: 'school_management');
if (!defined('DB_USER')) define('DB_USER', $_ENV['DB_USER'] ?? getenv('DB_USER') ?: 'root');
if (!defined('DB_PASS')) define('DB_PASS', $_ENV['DB_PASS'] ?? getenv('DB_PASS') ?: '');
if (!defined('GEMINI_API_KEY')) define('GEMINI_API_KEY', $_ENV['GEMINI_API_KEY'] ?? getenv('GEMINI_API_KEY') ?: '');

// ── 3–5. HTTP-only: CORS + security headers + OPTIONS fast-exit ──────────────
// Skip entirely when running from CLI (migrations, scripts).
if (PHP_SAPI !== 'cli') {
    $allowedOrigin = $_ENV['ALLOWED_ORIGIN'] ?? getenv('ALLOWED_ORIGIN') ?: '*';
    $requestOrigin = $_SERVER['HTTP_ORIGIN'] ?? '';

    if ($allowedOrigin === '*') {
        header('Access-Control-Allow-Origin: *');
    } elseif ($requestOrigin === $allowedOrigin) {
        header('Access-Control-Allow-Origin: ' . $allowedOrigin);
        header('Vary: Origin');
    } else {
        // Origin mismatch — emit the configured origin; browser CORS check will block mismatches.
        header('Access-Control-Allow-Origin: ' . $allowedOrigin);
    }

    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
    header('Access-Control-Allow-Credentials: true');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: DENY');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    header("Content-Security-Policy: default-src 'none'");

    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(204);
        exit();
    }
}
