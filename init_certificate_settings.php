<?php
// Initialize Certificate Settings
// Run this script once to add certificate settings to your database

header('Content-Type: text/plain');
echo "Initializing Certificate Settings...\n\n";

require_once 'api/db.php';

try {
    // Certificate settings to insert
    $certificateSettings = [
        ['cert1', 'certificate_school_name', 'St. Anthony Integrated School', 'School name displayed on Certificate of Enrollment'],
        ['cert2', 'certificate_school_address', '123 Education Street, Barangay Learning, City of Knowledge, Philippines', 'School address displayed on Certificate of Enrollment'],
        ['cert3', 'certificate_school_email', 'info@staintony.edu.ph', 'School email displayed on Certificate of Enrollment'],
        ['cert4', 'certificate_school_phone', '(02) 123-4567', 'School phone number displayed on Certificate of Enrollment'],
        ['cert5', 'certificate_school_logo', '', 'Path to school logo file for Certificate of Enrollment'],
        ['cert6', 'certificate_municipality_logo', '', 'Path to municipality logo file for Certificate of Enrollment'],
        ['cert7', 'certificate_school_year', '2024-2025', 'School year displayed on Certificate of Enrollment']
    ];

    $inserted = 0;
    $updated = 0;

    foreach ($certificateSettings as $setting) {
        $stmt = $pdo->prepare("
            INSERT INTO settings (id, setting_key, setting_value, description)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
            setting_value = VALUES(setting_value),
            description = VALUES(description)
        ");

        $stmt->execute($setting);
        $inserted += $stmt->rowCount() > 0 ? 1 : 0;
        $updated += $stmt->rowCount() === 0 ? 1 : 0;
    }

    echo "✅ Certificate settings initialization completed!\n";
    echo "📊 Results:\n";
    echo "   - Settings processed: " . count($certificateSettings) . "\n";
    echo "   - New settings added: $inserted\n";
    echo "   - Existing settings updated: $updated\n\n";

    echo "🎯 Next steps:\n";
    echo "1. Go to System Settings in your application\n";
    echo "2. Look for 'Certificate of Enrollment Settings' section\n";
    echo "3. You should now see 7 editable fields\n";
    echo "4. Edit the values and upload logos as needed\n\n";

    echo "🔗 Test URL: http://localhost:3001 (if using Vite dev server)\n";

} catch (Exception $e) {
    echo "❌ Error initializing certificate settings:\n";
    echo $e->getMessage() . "\n";
}
?>
