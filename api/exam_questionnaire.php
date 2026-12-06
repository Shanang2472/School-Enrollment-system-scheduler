<?php
// =============================================================================
// exam_questionnaire.php — Questionnaire builder + student exam-taking API
// =============================================================================
require_once __DIR__ . '/bootstrap.php';
header('Content-Type: application/json');
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','ADVISER','TEACHER','STUDENT']);

$isStaff   = in_array($user['role'], ['ADMIN','PRINCIPAL','ADVISER','TEACHER'], true);
$isStudent = $user['role'] === 'STUDENT';

try {
    // ══════════════════════════════════════════════════════════════════════════
    // GET
    // ══════════════════════════════════════════════════════════════════════════
    if ($method === 'GET') {
        $resource = trim((string)($_GET['resource'] ?? 'questions'));
        $examId   = trim((string)($_GET['examId']   ?? ''));

        // ── questions list ────────────────────────────────────────────────────
        if ($resource === 'questions') {
            if (!$examId) { http_response_code(400); echo json_encode(['error' => 'examId required']); exit; }

            // Students can only see questions on a published, open exam
            if ($isStudent) {
                $examRow = $pdo->prepare(
                    "SELECT isPublished, openAt, closeAt, sectionId, gradeLevel, schoolYear, duration
                     FROM examinations WHERE id = ?"
                );
                $examRow->execute([$examId]);
                $exam = $examRow->fetch();
                if (!$exam) {
                    http_response_code(404); echo json_encode(['error' => 'Exam not found']); exit;
                }

                $studentId = $user['linkedEntityId'] ?? '';
                $subStmt = $pdo->prepare(
                    "SELECT status, startedAt, submittedAt, totalScore, totalPoints, percentage,
                            GREATEST(TIMESTAMPDIFF(SECOND, startedAt, NOW()), 0) AS elapsedSeconds
                     FROM exam_submissions WHERE examinationId = ? AND studentId = ?"
                );
                $subStmt->execute([$examId, $studentId]);
                $submission = $subStmt->fetch() ?: null;
                $alreadySubmitted = in_array($submission['status'] ?? '', ['SUBMITTED', 'GRADED'], true);

                if (!$exam['isPublished'] && !$alreadySubmitted) {
                    http_response_code(403); echo json_encode(['error' => 'Exam not available']); exit;
                }
                $now = new DateTime('now');
                if (!$alreadySubmitted && $exam['openAt'] && new DateTime($exam['openAt']) > $now) {
                    http_response_code(403); echo json_encode(['error' => 'Exam has not opened yet']); exit;
                }
                if (!$alreadySubmitted && $exam['closeAt'] && new DateTime($exam['closeAt']) < $now) {
                    http_response_code(403); echo json_encode(['error' => 'Exam has already closed']); exit;
                }

                // Verify student is in the right section/grade
                $stuRow    = $pdo->prepare("SELECT sectionId, gradeLevel, schoolYear FROM students WHERE id = ?");
                $stuRow->execute([$studentId]);
                $stu = $stuRow->fetch();
                if (!$stu) { http_response_code(403); echo json_encode(['error' => 'Student record not found']); exit; }

                if ($exam['sectionId'] && $exam['sectionId'] !== $stu['sectionId']) {
                    http_response_code(403); echo json_encode(['error' => 'This exam is not assigned to your section']); exit;
                }
                if ($exam['gradeLevel'] && $exam['gradeLevel'] !== $stu['gradeLevel']) {
                    http_response_code(403); echo json_encode(['error' => 'This exam is not for your grade level']); exit;
                }

                // Fetch questions — hide correctAnswer / explanation from students
                $stmt = $pdo->prepare(
                    "SELECT id, sortOrder, questionType, questionText, imageUrl, points, choices
                     FROM exam_questions WHERE examinationId = ? ORDER BY sortOrder ASC"
                );
                $stmt->execute([$examId]);
                $questions = $stmt->fetchAll();
                foreach ($questions as &$q) {
                    $q['choices'] = $q['choices'] ? json_decode($q['choices'], true) : [];
                    // Strip isCorrect from choices
                    if (is_array($q['choices'])) {
                        $q['choices'] = array_map(function($c) {
                            return ['id' => $c['id'], 'text' => $c['text']];
                        }, $q['choices']);
                    }
                }
                unset($q);

                // Also return student's existing answers and submission status
                $ansStmt = $pdo->prepare(
                    "SELECT questionId, answerText FROM exam_student_answers WHERE examinationId = ? AND studentId = ?"
                );
                $ansStmt->execute([$examId, $studentId]);
                $answers = [];
                foreach ($ansStmt->fetchAll() as $row) {
                    $answers[$row['questionId']] = $row['answerText'];
                }

                // Record/refresh start time if not yet started
                if (!$submission) {
                    $subId = 'esub-' . substr(md5($examId . $studentId . microtime()), 0, 20);
                    $pdo->prepare(
                        "INSERT IGNORE INTO exam_submissions (id, examinationId, studentId, status, startedAt)
                         VALUES (?, ?, ?, 'IN_PROGRESS', NOW())"
                    )->execute([$subId, $examId, $studentId]);
                    $subStmt->execute([$examId, $studentId]);
                    $submission = $subStmt->fetch() ?: null;
                }

                $remainingSeconds = null;
                $durationMinutes = (int)($exam['duration'] ?? 0);
                if ($durationMinutes > 0 && $submission && !empty($submission['startedAt'])) {
                    $elapsedSeconds = max(0, (int)($submission['elapsedSeconds'] ?? 0));
                    $remainingSeconds = max(0, ($durationMinutes * 60) - $elapsedSeconds);
                }

                echo json_encode([
                    'questions'  => $questions,
                    'answers'    => $answers,
                    'submission' => $submission,
                    'remainingSeconds' => $remainingSeconds,
                ]);
                exit;
            }

            // Staff: return full question data
            $stmt = $pdo->prepare(
                "SELECT * FROM exam_questions WHERE examinationId = ? ORDER BY sortOrder ASC"
            );
            $stmt->execute([$examId]);
            $questions = $stmt->fetchAll();
            foreach ($questions as &$q) {
                $q['choices'] = $q['choices'] ? json_decode($q['choices'], true) : [];
            }
            unset($q);
            echo json_encode($questions);
            exit;
        }

        // ── student exam list (open/published exams for the student) ──────────
        if ($resource === 'student_exams' && $isStudent) {
            $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
            $studentId  = $user['linkedEntityId'] ?? '';
            if (!$studentId) { http_response_code(403); echo json_encode(['error' => 'No linked student']); exit; }

            $stuRow = $pdo->prepare("SELECT sectionId, gradeLevel FROM students WHERE id = ?");
            $stuRow->execute([$studentId]);
            $stu = $stuRow->fetch();
            if (!$stu) { http_response_code(404); echo json_encode(['error' => 'Student not found']); exit; }

            $sql  = "SELECT e.*, s.name AS subjectName, sec.name AS sectionName,
                            esub.status AS submissionStatus, esub.totalScore, esub.percentage, esub.submittedAt,
                            (SELECT COUNT(*) FROM exam_questions eq WHERE eq.examinationId = e.id) AS questionCount
                     FROM examinations e
                     LEFT JOIN subjects s ON s.id = e.subjectId
                     LEFT JOIN sections sec ON sec.id = e.sectionId
                     LEFT JOIN exam_submissions esub ON esub.examinationId = e.id AND esub.studentId = ?
                     WHERE e.isPublished = 1
                       AND (e.sectionId IS NULL OR e.sectionId = '' OR e.sectionId = ?)
                       AND e.gradeLevel = ?";
            $params = [$studentId, $stu['sectionId'], $stu['gradeLevel']];
            if ($schoolYear) { $sql .= " AND e.schoolYear = ?"; $params[] = $schoolYear; }
            $sql .= " ORDER BY e.examDate DESC, e.createdAt DESC";

            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $exams = $stmt->fetchAll();

            // Filter: only show exams that are within open/close window OR have no window set
            $now    = new DateTime('now');
            $result = [];
            foreach ($exams as $exam) {
                $open  = $exam['openAt']  ? new DateTime($exam['openAt'])  : null;
                $close = $exam['closeAt'] ? new DateTime($exam['closeAt']) : null;
                $exam['isOpen']   = (!$open || $open <= $now) && (!$close || $close >= $now);
                $exam['isUpcoming'] = $open && $open > $now;
                $exam['isPast']   = $close && $close < $now;
                $result[] = $exam;
            }
            echo json_encode($result);
            exit;
        }

        // ── submission results (staff view) ───────────────────────────────────
        if ($resource === 'submissions' && $isStaff) {
            if (!$examId) { http_response_code(400); echo json_encode(['error' => 'examId required']); exit; }
            $stmt = $pdo->prepare(
                "SELECT es.*, s.firstName, s.lastName
                 FROM exam_submissions es
                 JOIN students s ON s.id = es.studentId
                 WHERE es.examinationId = ?
                 ORDER BY es.submittedAt DESC"
            );
            $stmt->execute([$examId]);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // ── individual student result detail ──────────────────────────────────
        if ($resource === 'my_results' && $isStudent) {
            if (!$examId) { http_response_code(400); echo json_encode(['error' => 'examId required']); exit; }
            $studentId = $user['linkedEntityId'] ?? '';

            $examStmt = $pdo->prepare(
                "SELECT schoolYear, gradeLevel, sectionId FROM examinations WHERE id = ?"
            );
            $examStmt->execute([$examId]);
            $exam = $examStmt->fetch();
            if (!$exam) { http_response_code(404); echo json_encode(['error' => 'Exam not found']); exit; }

            $subStmt = $pdo->prepare(
                "SELECT * FROM exam_submissions WHERE examinationId = ? AND studentId = ?"
            );
            $subStmt->execute([$examId, $studentId]);
            $submission = $subStmt->fetch();
            if (!$submission || !in_array($submission['status'], ['SUBMITTED', 'GRADED'], true)) {
                echo json_encode(['error' => 'Results not yet available']); exit;
            }

            $completionSql = "SELECT COUNT(*) AS eligibleCount,
                                     SUM(es.status IN ('SUBMITTED','GRADED')) AS completedCount
                              FROM students s
                              LEFT JOIN exam_submissions es
                                     ON es.studentId = s.id AND es.examinationId = ?
                              WHERE s.schoolYear = ? AND s.gradeLevel = ?
                                AND s.enrollmentStatus = 'ENROLLED'";
            $completionParams = [$examId, $exam['schoolYear'], $exam['gradeLevel']];
            if ($exam['sectionId'] !== null && $exam['sectionId'] !== '') {
                $completionSql .= " AND s.sectionId = ?";
                $completionParams[] = $exam['sectionId'];
            }
            $completionStmt = $pdo->prepare($completionSql);
            $completionStmt->execute($completionParams);
            $completion = $completionStmt->fetch() ?: [];
            $eligibleCount = (int)($completion['eligibleCount'] ?? 0);
            $reviewReleased = $eligibleCount > 0
                && (int)($completion['completedCount'] ?? 0) >= $eligibleCount;

            $stmt = $pdo->prepare(
                "SELECT eq.sortOrder, eq.questionText, eq.questionType, eq.choices,
                        eq.correctAnswer, eq.explanation, eq.points,
                        esa.answerText, esa.isCorrect, esa.pointsEarned
                 FROM exam_questions eq
                 LEFT JOIN exam_student_answers esa
                        ON esa.questionId = eq.id AND esa.studentId = ?
                 WHERE eq.examinationId = ?
                 ORDER BY eq.sortOrder ASC"
            );
            $stmt->execute([$studentId, $examId]);
            $rows = $stmt->fetchAll();
            foreach ($rows as &$r) {
                $r['choices'] = $r['choices'] ? json_decode($r['choices'], true) : [];
                if (!$reviewReleased) {
                    unset($r['correctAnswer'], $r['explanation'], $r['isCorrect'], $r['pointsEarned']);
                    if (is_array($r['choices'])) {
                        $r['choices'] = array_map(function($choice) {
                            return ['id' => $choice['id'] ?? null, 'text' => $choice['text'] ?? ''];
                        }, $r['choices']);
                    }
                }
            }
            unset($r);
            echo json_encode([
                'submission' => $submission,
                'questions' => $rows,
                'reviewReleased' => $reviewReleased,
            ]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown resource']);
        exit;
    }

    // ══════════════════════════════════════════════════════════════════════════
    // POST
    // ══════════════════════════════════════════════════════════════════════════
    if ($method === 'POST') {
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        // ── save_question (staff only) ────────────────────────────────────────
        if ($action === 'save_question' && $isStaff) {
            $examId      = trim((string)($data['examinationId'] ?? ''));
            $qText       = trim((string)($data['questionText']  ?? ''));
            $qType       = trim((string)($data['questionType']  ?? 'MULTIPLE_CHOICE'));
            $points      = (float)($data['points'] ?? 1);
            $sortOrder   = (int)($data['sortOrder'] ?? 0);
            $choices     = isset($data['choices']) && is_array($data['choices']) ? $data['choices'] : null;
            $correct     = isset($data['correctAnswer']) ? trim((string)$data['correctAnswer']) : null;
            $explanation = isset($data['explanation'])   ? trim((string)$data['explanation'])   : null;
            $imageUrl    = isset($data['imageUrl'])       ? trim((string)$data['imageUrl'])      : null;

            if (!$examId || !$qText || $points <= 0) {
                http_response_code(400);
                echo json_encode(['error' => 'examinationId, questionText, and points > 0 are required']);
                exit;
            }

            // Validate exam exists
            $examCheck = $pdo->prepare("SELECT id FROM examinations WHERE id = ?");
            $examCheck->execute([$examId]);
            if (!$examCheck->fetch()) { http_response_code(404); echo json_encode(['error' => 'Exam not found']); exit; }

            // Auto-assign sortOrder if 0
            if ($sortOrder === 0) {
                $maxStmt = $pdo->prepare("SELECT COALESCE(MAX(sortOrder),0)+1 FROM exam_questions WHERE examinationId = ?");
                $maxStmt->execute([$examId]);
                $sortOrder = (int)$maxStmt->fetchColumn();
            }

            $id = trim((string)($data['id'] ?? '')) ?: ('eq-' . uniqid());
            $pdo->prepare(
                "INSERT INTO exam_questions
                   (id, examinationId, sortOrder, questionType, questionText, imageUrl, points, choices, correctAnswer, explanation)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                   sortOrder=VALUES(sortOrder), questionType=VALUES(questionType),
                   questionText=VALUES(questionText), imageUrl=VALUES(imageUrl),
                   points=VALUES(points), choices=VALUES(choices),
                   correctAnswer=VALUES(correctAnswer), explanation=VALUES(explanation),
                   updatedAt=NOW()"
            )->execute([
                $id, $examId, $sortOrder, $qType, $qText, $imageUrl, $points,
                $choices !== null ? json_encode($choices) : null,
                $correct, $explanation,
            ]);

            // Sync totalItems on the parent exam
            $countStmt = $pdo->prepare("SELECT COUNT(*) FROM exam_questions WHERE examinationId = ?");
            $countStmt->execute([$examId]);
            $count = (int)$countStmt->fetchColumn();
            $pointsStmt = $pdo->prepare("SELECT COALESCE(SUM(points),0) FROM exam_questions WHERE examinationId = ?");
            $pointsStmt->execute([$examId]);
            $totalPts = (float)$pointsStmt->fetchColumn();
            $pdo->prepare("UPDATE examinations SET totalItems = ?, totalPoints = ? WHERE id = ?")
                ->execute([$count, $totalPts, $examId]);

            logAuditEvent('SAVE', 'EXAM_QUESTION', $id);
            echo json_encode(['success' => true, 'id' => $id, 'totalItems' => $count, 'totalPoints' => $totalPts]);
            exit;
        }

        // ── reorder_questions (staff only) ────────────────────────────────────
        if ($action === 'reorder_questions' && $isStaff) {
            $items = is_array($data['items'] ?? null) ? $data['items'] : [];
            $pdo->beginTransaction();
            $stmt = $pdo->prepare("UPDATE exam_questions SET sortOrder = ? WHERE id = ?");
            foreach ($items as $item) {
                $stmt->execute([(int)$item['sortOrder'], (string)$item['id']]);
            }
            $pdo->commit();
            echo json_encode(['success' => true]);
            exit;
        }

        // ── submit_answers (student only) ─────────────────────────────────────
        if ($action === 'submit_answers' && $isStudent) {
            $examId    = trim((string)($data['examinationId'] ?? ''));
            $answers   = is_array($data['answers']  ?? null) ? $data['answers']  : [];
            $isFinal   = !empty($data['isFinal']);
            $studentId = $user['linkedEntityId'] ?? '';

            if (!$examId || !$studentId) {
                http_response_code(400); echo json_encode(['error' => 'examinationId and linked student required']); exit;
            }

            // Check exam is open
            $examRow = $pdo->prepare(
                "SELECT isPublished, openAt, closeAt, sectionId, gradeLevel, totalPoints
                 FROM examinations WHERE id = ?"
            );
            $examRow->execute([$examId]);
            $exam = $examRow->fetch();
            if (!$exam || !$exam['isPublished']) {
                http_response_code(403); echo json_encode(['error' => 'Exam not available']); exit;
            }
            $now = new DateTime('now');
            if ($exam['openAt'] && new DateTime($exam['openAt']) > $now) {
                http_response_code(403); echo json_encode(['error' => 'Exam has not opened yet']); exit;
            }
            if ($exam['closeAt'] && new DateTime($exam['closeAt']) < $now) {
                http_response_code(403); echo json_encode(['error' => 'Exam has already closed']); exit;
            }

            // Prevent re-submission
            $subCheck = $pdo->prepare("SELECT status FROM exam_submissions WHERE examinationId = ? AND studentId = ?");
            $subCheck->execute([$examId, $studentId]);
            $existingSub = $subCheck->fetch();
            if ($existingSub && in_array($existingSub['status'], ['SUBMITTED', 'GRADED'], true)) {
                http_response_code(409); echo json_encode(['error' => 'Exam already submitted']); exit;
            }

            // Load questions for auto-grading
            $qStmt = $pdo->prepare(
                "SELECT id, questionType, choices, correctAnswer, points
                 FROM exam_questions WHERE examinationId = ?"
            );
            $qStmt->execute([$examId]);
            $questionMap = [];
            foreach ($qStmt->fetchAll() as $q) {
                $q['choices'] = $q['choices'] ? json_decode($q['choices'], true) : [];
                $questionMap[$q['id']] = $q;
            }

            $pdo->beginTransaction();
            $ansStat = $pdo->prepare(
                "INSERT INTO exam_student_answers
                   (id, examinationId, questionId, studentId, answerText, isCorrect, pointsEarned, submittedAt)
                 VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
                 ON DUPLICATE KEY UPDATE
                   answerText=VALUES(answerText), isCorrect=VALUES(isCorrect),
                   pointsEarned=VALUES(pointsEarned), submittedAt=NOW()"
            );

            $totalEarned = 0.0;
            $allAutoGraded = true;

            foreach ($answers as $qId => $answerText) {
                $qId     = (string)$qId;
                $ansText = trim((string)$answerText);
                $q       = $questionMap[$qId] ?? null;
                if (!$q || $ansText === '') continue;

                $isCorrect    = null;
                $pointsEarned = null;

                if ($isFinal && in_array($q['questionType'], ['MULTIPLE_CHOICE', 'TRUE_FALSE'], true)) {
                    // answerText is the choice id
                    $isCorrect = false;
                    foreach ($q['choices'] as $choice) {
                        if ((string)$choice['id'] === $ansText && !empty($choice['isCorrect'])) {
                            $isCorrect    = true;
                            break;
                        }
                    }
                    $pointsEarned = $isCorrect ? (float)$q['points'] : 0.0;
                    $totalEarned += $pointsEarned;

                } elseif ($isFinal && in_array($q['questionType'], ['SHORT_ANSWER', 'IDENTIFICATION'], true)) {
                    // Compare against pipe-separated acceptable answers (case-insensitive)
                    $correct   = trim((string)($q['correctAnswer'] ?? ''));
                    $acceptable = array_map('trim', explode('|', strtolower($correct)));
                    $isCorrect  = in_array(strtolower($ansText), $acceptable, true);
                    $pointsEarned = $isCorrect ? (float)$q['points'] : 0.0;
                    $totalEarned += $pointsEarned;

                } elseif ($isFinal) {
                    // ESSAY — requires manual grading
                    $isCorrect    = null;
                    $pointsEarned = null;
                    $allAutoGraded = false;
                }

                $answerId = 'eans-' . substr(md5($examId . $qId . $studentId), 0, 20);
                $ansStat->execute([$answerId, $examId, $qId, $studentId, $ansText, $isCorrect, $pointsEarned]);
            }

            // Update / create submission record
            if ($isFinal) {
                $totalPts   = (float)$exam['totalPoints'];
                $percentage = $totalPts > 0 ? round(($totalEarned / $totalPts) * 100, 2) : 0;
                $status     = $allAutoGraded ? 'SUBMITTED' : 'SUBMITTED';

                $subId = 'esub-' . substr(md5($examId . $studentId . microtime()), 0, 20);
                $pdo->prepare(
                    "INSERT INTO exam_submissions
                       (id, examinationId, studentId, status, startedAt, submittedAt, totalScore, totalPoints, percentage)
                     VALUES (?, ?, ?, 'SUBMITTED', NOW(), NOW(), ?, ?, ?)
                     ON DUPLICATE KEY UPDATE
                       status='SUBMITTED', submittedAt=NOW(),
                       totalScore=VALUES(totalScore), totalPoints=VALUES(totalPoints),
                       percentage=VALUES(percentage)"
                )->execute([$subId, $examId, $studentId, $totalEarned, $totalPts, $percentage]);

                // Also write / update exam_results for compatibility with existing gradebook
                $resultId = 'er-' . substr(md5($examId . $studentId), 0, 20);
                $pdo->prepare(
                    "INSERT INTO exam_results (id, examinationId, studentId, score, percentage)
                     VALUES (?, ?, ?, ?, ?)
                     ON DUPLICATE KEY UPDATE score=VALUES(score), percentage=VALUES(percentage)"
                )->execute([$resultId, $examId, $studentId, $totalEarned, $percentage]);
            } else {
                // Auto-save (draft)
                $subId = 'esub-' . substr(md5($examId . $studentId . 'draft'), 0, 20);
                $pdo->prepare(
                    "INSERT INTO exam_submissions
                       (id, examinationId, studentId, status, startedAt)
                     VALUES (?, ?, ?, 'IN_PROGRESS', NOW())
                     ON DUPLICATE KEY UPDATE status=IF(status='SUBMITTED','SUBMITTED','IN_PROGRESS')"
                )->execute([$subId, $examId, $studentId]);
            }

            $pdo->commit();
            echo json_encode([
                'success'     => true,
                'isFinal'     => $isFinal,
                'totalEarned' => $totalEarned,
                'totalPoints' => (float)$exam['totalPoints'],
                'percentage'  => $totalEarned > 0 ? round(($totalEarned / (float)$exam['totalPoints']) * 100, 2) : 0,
            ]);
            exit;
        }

        // ── grade_essay (staff only) ───────────────────────────────────────────
        if ($action === 'grade_essay' && $isStaff) {
            $answerId     = trim((string)($data['answerId']     ?? ''));
            $pointsEarned = isset($data['pointsEarned']) ? (float)$data['pointsEarned'] : 0.0;
            $isCorrect    = $pointsEarned > 0 ? 1 : 0;
            if (!$answerId) { http_response_code(400); echo json_encode(['error' => 'answerId required']); exit; }
            $pdo->prepare(
                "UPDATE exam_student_answers SET isCorrect = ?, pointsEarned = ? WHERE id = ?"
            )->execute([$isCorrect, $pointsEarned, $answerId]);

            // Recalculate submission score
            $ansRow = $pdo->prepare(
                "SELECT examinationId, studentId FROM exam_student_answers WHERE id = ?"
            );
            $ansRow->execute([$answerId]);
            $ansInfo = $ansRow->fetch();
            if ($ansInfo) {
                _recalcSubmissionScore($pdo, $ansInfo['examinationId'], $ansInfo['studentId']);
            }
            echo json_encode(['success' => true]);
            exit;
        }

        // ── update_exam_window (staff only) ───────────────────────────────────
        if ($action === 'update_exam_window' && $isStaff) {
            $examId  = trim((string)($data['examinationId'] ?? ''));
            $openAt  = trim((string)($data['openAt']  ?? '')) ?: null;
            $closeAt = trim((string)($data['closeAt'] ?? '')) ?: null;
            if (!$examId) { http_response_code(400); echo json_encode(['error' => 'examinationId required']); exit; }
            $pdo->prepare(
                "UPDATE examinations SET openAt = ?, closeAt = ? WHERE id = ?"
            )->execute([$openAt, $closeAt, $examId]);
            logAuditEvent('UPDATE_WINDOW', 'EXAMINATION', $examId);
            echo json_encode(['success' => true]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
        exit;
    }

    // ══════════════════════════════════════════════════════════════════════════
    // DELETE
    // ══════════════════════════════════════════════════════════════════════════
    if ($method === 'DELETE' && $isStaff) {
        $questionId = trim((string)($_GET['questionId'] ?? ''));
        if (!$questionId) { http_response_code(400); echo json_encode(['error' => 'questionId required']); exit; }

        // Get exam reference before delete
        $eRow = $pdo->prepare("SELECT examinationId FROM exam_questions WHERE id = ?");
        $eRow->execute([$questionId]);
        $eInfo = $eRow->fetch();

        $pdo->prepare("DELETE FROM exam_questions WHERE id = ?")->execute([$questionId]);
        logAuditEvent('DELETE', 'EXAM_QUESTION', $questionId);

        if ($eInfo) {
            // Resync totalItems / totalPoints
            $countStmt = $pdo->prepare("SELECT COUNT(*) FROM exam_questions WHERE examinationId = ?");
            $countStmt->execute([$eInfo['examinationId']]);
            $count = (int)$countStmt->fetchColumn();
            $pointsStmt = $pdo->prepare("SELECT COALESCE(SUM(points),0) FROM exam_questions WHERE examinationId = ?");
            $pointsStmt->execute([$eInfo['examinationId']]);
            $totalPts = (float)$pointsStmt->fetchColumn();
            $pdo->prepare("UPDATE examinations SET totalItems = ?, totalPoints = ? WHERE id = ?")
                ->execute([$count, $totalPts, $eInfo['examinationId']]);
        }
        echo json_encode(['success' => true]);
        exit;
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}

// ── Helper ─────────────────────────────────────────────────────────────────────
function _recalcSubmissionScore(PDO $pdo, string $examId, string $studentId): void {
    $totalStmt = $pdo->prepare(
        "SELECT COALESCE(SUM(pointsEarned),0)
         FROM exam_student_answers
         WHERE examinationId = ? AND studentId = ? AND pointsEarned IS NOT NULL"
    );
    $totalStmt->execute([$examId, $studentId]);
    $totalEarned = (float)$totalStmt->fetchColumn();

    $tpStmt = $pdo->prepare("SELECT totalPoints FROM examinations WHERE id = ?");
    $tpStmt->execute([$examId]);
    $totalPoints = (float)$tpStmt->fetchColumn();
    $percentage  = $totalPoints > 0 ? round(($totalEarned / $totalPoints) * 100, 2) : 0;

    $pdo->prepare(
        "UPDATE exam_submissions SET totalScore=?, totalPoints=?, percentage=? WHERE examinationId=? AND studentId=?"
    )->execute([$totalEarned, $totalPoints, $percentage, $examId, $studentId]);

    // Also update exam_results
    $pdo->prepare(
        "UPDATE exam_results SET score=?, percentage=? WHERE examinationId=? AND studentId=?"
    )->execute([$totalEarned, $percentage, $examId, $studentId]);
}
