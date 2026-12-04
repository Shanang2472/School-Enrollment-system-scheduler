<?php
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

// Increase execution time for long-running Gemini API requests
set_time_limit(300);


if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once 'auth_helper.php';
requireApiUser(['ADMIN', 'PRINCIPAL']);

// Load env.local file to read GEMINI_API_KEY
$env = [];
$envFile = __DIR__ . '/../.env.local';
if (file_exists($envFile)) {
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    foreach ($lines as $line) {
        $line = trim($line);
        if (empty($line) || strpos($line, '#') === 0) continue;
        if (strpos($line, '=') !== false) {
            list($name, $value) = explode('=', $line, 2);
            $env[trim($name)] = trim($value);
        }
    }
}

$apiKey = $env['GEMINI_API_KEY'] ?? getenv('GEMINI_API_KEY');

if (!$apiKey) {
    http_response_code(500);
    echo json_encode(['error' => 'Gemini API Key not configured in .env.local']);
    exit();
}

$input = json_decode(file_get_contents('php://input'), true);
if (empty($input)) {
    http_response_code(400);
    echo json_encode(['error' => 'No input data provided']);
    exit();
}

$teachers = $input['teachers'] ?? [];
$sections = $input['sections'] ?? [];
$subjectsMap = $input['subjectsMap'] ?? [];
$timeSlots = $input['timeSlots'] ?? [];
$shift = $input['shift'] ?? 'AM';

// Clean data representation to minimize prompt size
$cleanTeachers = array_map(function($t) {
    return [
        'id' => $t['id'],
        'name' => $t['name'],
        'specialization' => $t['specialization'] ?? [],
        'learningAreas' => $t['learningAreas'] ?? '',
        'availability' => $t['availability'] ?? []
    ];
}, $teachers);

$cleanSections = array_map(function($s) {
    return [
        'id' => $s['id'],
        'name' => $s['name'],
        'gradeLevel' => $s['gradeLevel'],
        'adviserId' => $s['adviserId'] ?? null
    ];
}, $sections);

// Construct system instruction and user prompt
$systemInstruction = "You are an expert school scheduler for DepEd (Department of Education). Your task is to generate a conflict-free class schedule for a list of school sections and teachers, matching subjects to teacher specializations and avoiding any schedule conflicts.";

$prompt = "Generate a conflict-free class schedule for the school year.
Shift: {$shift}
Time Slots: " . json_encode($timeSlots) . "

Rules:
1. Each section must be scheduled for all of its required subjects.
2. The subjects required for each section are based on its grade level. Here is the subjects map: " . json_encode($subjectsMap) . "
3. Assign exactly ONE teacher to each subject in each section.
4. Schedule each subject into one of the available Time Slots.
5. NO CONFLICTS ALLOWED:
   - A teacher CANNOT be assigned to teach in more than one section during the same time slot.
   - A teacher cannot teach more than 6 classes per day (270 minutes total load).
6. SPECIALIZATION MATCHING:
   - Match teachers to subjects according to their specialization/learningAreas (e.g. a teacher with 'FILIPINO' specialization or major should teach Filipino, etc.).
7. ADVISER ASSIGNMENT:
   - If a section has an adviser (adviserId is not null), that adviser should preferably be assigned to teach at least one subject (e.g. VE / EsP or their major subject) in their advisory section.
8. Every schedule entry must return: sectionId, subject, teacherId, startTime, endTime.
9. Time format must be 'HH:MM:SS' (24-hour format).

Here is the sections data:
" . json_encode($cleanSections) . "

Here is the teachers data:
" . json_encode($cleanTeachers) . "

Return a JSON array of schedules. Each item MUST have fields: sectionId, subject, teacherId, startTime, endTime.";

// Prepare Gemini API Request Body
$requestData = [
    'contents' => [
        [
            'role' => 'user',
            'parts' => [
                ['text' => $prompt]
            ]
        ]
    ],
    'systemInstruction' => [
        'parts' => [
            ['text' => $systemInstruction]
        ]
    ],
    'generationConfig' => [
        'responseMimeType' => 'application/json',
        'responseSchema' => [
            'type' => 'ARRAY',
            'items' => [
                'type' => 'OBJECT',
                'properties' => [
                    'sectionId' => ['type' => 'STRING'],
                    'subject' => ['type' => 'STRING'],
                    'teacherId' => ['type' => 'STRING'],
                    'startTime' => [
                        'type' => 'STRING',
                        'description' => 'Start time in HH:MM:SS format (e.g. 06:00:00)'
                    ],
                    'endTime' => [
                        'type' => 'STRING',
                        'description' => 'End time in HH:MM:SS format (e.g. 06:45:00)'
                    ]
                ],
                'required' => ['sectionId', 'subject', 'teacherId', 'startTime', 'endTime']
            ]
        ]
    ]
];

$url = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=" . $apiKey;

$ch = curl_init($url);
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($requestData));
curl_setopt($ch, CURLOPT_HTTPHEADER, [
    'Content-Type: application/json'
]);
curl_setopt($ch, CURLOPT_TIMEOUT, 290); // 290 seconds timeout for cURL
curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false); // Bypass SSL verification for local XAMPP

$response = curl_exec($ch);
$httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);

if (curl_errno($ch)) {
    http_response_code(500);
    echo json_encode(['error' => 'Curl error: ' . curl_error($ch)]);
    curl_close($ch);
    exit();
}

curl_close($ch);

if ($httpCode !== 200) {
    http_response_code($httpCode);
    echo json_encode([
        'error' => 'Gemini API call failed',
        'details' => json_decode($response, true) ?? $response
    ]);
    exit();
}

$responseData = json_decode($response, true);
$candidateText = $responseData['candidates'][0]['content']['parts'][0]['text'] ?? '';

if (empty($candidateText)) {
    http_response_code(500);
    echo json_encode(['error' => 'Empty response from Gemini API', 'response' => $responseData]);
    exit();
}

// Directly output the clean JSON list generated by Gemini (since we requested application/json structure)
echo $candidateText;
