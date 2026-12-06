<?php
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json');

// Increase execution time for long-running Gemini API requests
set_time_limit(300);

require_once __DIR__ . '/auth_helper.php';
requireApiUser(['ADMIN', 'PRINCIPAL']);

// GEMINI_API_KEY is loaded by bootstrap.php from .env.local
$apiKey = GEMINI_API_KEY;

if (!$apiKey) {
    http_response_code(500);
    echo json_encode(['error' => 'Gemini API key is not configured on the server']);
    exit();
}

$input = json_decode(file_get_contents('php://input'), true);
if (empty($input)) {
    http_response_code(400);
    echo json_encode(['error' => 'No input data provided']);
    exit();
}

$teachers    = $input['teachers']    ?? [];
$sections    = $input['sections']    ?? [];
$subjectsMap = $input['subjectsMap'] ?? [];
$timeSlots   = $input['timeSlots']   ?? [];
$shift       = $input['shift']       ?? 'AM';

// Sanitise data sent to the external API — only include fields we need.
$cleanTeachers = array_map(fn($t) => [
    'id'            => (string) ($t['id']             ?? ''),
    'name'          => (string) ($t['name']           ?? ''),
    'specialization'=> $t['specialization']            ?? [],
    'learningAreas' => (string) ($t['learningAreas']  ?? ''),
    'availability'  => $t['availability']              ?? [],
], $teachers);

$cleanSections = array_map(fn($s) => [
    'id'         => (string) ($s['id']         ?? ''),
    'name'       => (string) ($s['name']       ?? ''),
    'gradeLevel' => (string) ($s['gradeLevel'] ?? ''),
    'adviserId'  => $s['adviserId'] ?? null,
], $sections);

$systemInstruction = "You are an expert school scheduler for DepEd (Department of Education). "
    . "Your task is to generate a conflict-free class schedule for a list of school sections and teachers, "
    . "matching subjects to teacher specializations and avoiding any schedule conflicts.";

$prompt = "Generate a conflict-free class schedule for the school year.\n"
    . "Shift: {$shift}\n"
    . "Time Slots: " . json_encode($timeSlots) . "\n\n"
    . "Rules:\n"
    . "1. Each section must be scheduled for all of its required subjects.\n"
    . "2. The subjects required for each section are based on its grade level. Here is the subjects map: " . json_encode($subjectsMap) . "\n"
    . "3. Assign exactly ONE teacher to each subject in each section.\n"
    . "4. Schedule each subject into one of the available Time Slots.\n"
    . "5. NO CONFLICTS ALLOWED:\n"
    . "   - A teacher CANNOT be assigned to teach in more than one section during the same time slot.\n"
    . "   - A teacher cannot teach more than 6 classes per day (270 minutes total load).\n"
    . "6. SPECIALIZATION MATCHING: Match teachers to subjects according to their specialization/learningAreas.\n"
    . "7. ADVISER ASSIGNMENT: If a section has an adviser (adviserId is not null), that adviser should preferably "
    . "be assigned to teach at least one subject in their advisory section.\n"
    . "8. Every schedule entry must return: sectionId, subject, teacherId, startTime, endTime.\n"
    . "9. Time format must be 'HH:MM:SS' (24-hour format).\n\n"
    . "Sections: " . json_encode($cleanSections) . "\n\n"
    . "Teachers: " . json_encode($cleanTeachers);

$requestData = [
    'contents' => [[
        'role'  => 'user',
        'parts' => [['text' => $prompt]],
    ]],
    'systemInstruction' => [
        'parts' => [['text' => $systemInstruction]],
    ],
    'generationConfig' => [
        'responseMimeType' => 'application/json',
        'responseSchema'   => [
            'type'  => 'ARRAY',
            'items' => [
                'type'       => 'OBJECT',
                'properties' => [
                    'sectionId'  => ['type' => 'STRING'],
                    'subject'    => ['type' => 'STRING'],
                    'teacherId'  => ['type' => 'STRING'],
                    'startTime'  => ['type' => 'STRING', 'description' => 'HH:MM:SS (e.g. 06:00:00)'],
                    'endTime'    => ['type' => 'STRING', 'description' => 'HH:MM:SS (e.g. 06:45:00)'],
                ],
                'required' => ['sectionId', 'subject', 'teacherId', 'startTime', 'endTime'],
            ],
        ],
    ],
];

$url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=' . rawurlencode($apiKey);

$ch = curl_init($url);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST,          true);
curl_setopt($ch, CURLOPT_POSTFIELDS,    json_encode($requestData));
curl_setopt($ch, CURLOPT_HTTPHEADER,    ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_TIMEOUT,       290);
// SSL peer verification ON (required for production security).
// If you get SSL errors on a local XAMPP install, update your CA bundle:
//   Download https://curl.se/ca/cacert.pem and set curl.cainfo in php.ini.
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
$curlErr  = curl_error($ch);
curl_close($ch);

if ($curlErr) {
    http_response_code(502);
    echo json_encode(['error' => 'Failed to reach Gemini API', 'detail' => $curlErr]);
    exit();
}

if ($httpCode !== 200) {
    http_response_code(502);
    echo json_encode([
        'error'  => 'Gemini API returned an error',
        'status' => $httpCode,
        // Only include sanitised/non-sensitive detail
        'detail' => json_decode($response, true)['error']['message'] ?? 'Unknown error',
    ]);
    exit();
}

$responseData   = json_decode($response, true);
$candidateText  = $responseData['candidates'][0]['content']['parts'][0]['text'] ?? '';

if (empty($candidateText)) {
    http_response_code(502);
    echo json_encode(['error' => 'Empty response from Gemini API']);
    exit();
}

// Output the clean JSON the model produced (responseMimeType=application/json ensures it is a JSON array).
echo $candidateText;
