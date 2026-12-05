<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','ACCOUNTING']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $resource   = trim((string)($_GET['resource'] ?? 'summary'));
        $schoolYear = trim((string)($_GET['schoolYear'] ?? ''));
        $studentId  = trim((string)($_GET['studentId'] ?? ''));

        if ($resource === 'fee_types') {
            $sql = "SELECT * FROM fee_types WHERE 1=1";
            $params = [];
            if ($schoolYear !== '') { $sql .= " AND schoolYear = ?"; $params[] = $schoolYear; }
            $sql .= " AND isActive = 1 ORDER BY sortOrder, name";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        if ($resource === 'payments') {
            $sql = "SELECT p.*, s.firstName, s.lastName, s.lrn, ft.name AS feeName
                    FROM payments p
                    JOIN students s ON s.id = p.studentId
                    LEFT JOIN student_billing sb ON sb.id = p.billingId
                    LEFT JOIN fee_types ft ON ft.id = sb.feeTypeId
                    WHERE p.status = 'POSTED'";
            $params = [];
            if ($schoolYear !== '') { $sql .= " AND p.schoolYear = ?"; $params[] = $schoolYear; }
            if ($studentId !== '')  { $sql .= " AND p.studentId = ?";  $params[] = $studentId; }
            $sql .= " ORDER BY p.paymentDate DESC LIMIT 500";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        if ($resource === 'student_account') {
            if (!$studentId) { http_response_code(400); echo json_encode(['error' => 'studentId required']); exit; }
            $billing = $pdo->prepare(
                "SELECT sb.*, ft.name AS feeName, ft.amount AS standardAmount
                 FROM student_billing sb JOIN fee_types ft ON ft.id = sb.feeTypeId
                 WHERE sb.studentId = ? AND sb.schoolYear = ?"
            );
            $billing->execute([$studentId, $schoolYear]);
            $billingRows = $billing->fetchAll();

            $payments = $pdo->prepare(
                "SELECT * FROM payments WHERE studentId = ? AND schoolYear = ? AND status = 'POSTED'
                 ORDER BY paymentDate DESC"
            );
            $payments->execute([$studentId, $schoolYear]);
            $payRows = $payments->fetchAll();

            $totalAssessed = array_sum(array_column($billingRows, 'netAmount'));
            $totalPaid     = array_sum(array_column($payRows, 'amount'));

            echo json_encode([
                'billing'       => $billingRows,
                'payments'      => $payRows,
                'totalAssessed' => $totalAssessed,
                'totalPaid'     => $totalPaid,
                'balance'       => $totalAssessed - $totalPaid,
            ]);
            exit;
        }

        // Summary: collection report
        if ($resource === 'summary' && $schoolYear !== '') {
            $totalStmt = $pdo->prepare(
                "SELECT SUM(amount) AS total FROM payments
                 WHERE schoolYear = ? AND status = 'POSTED'"
            );
            $totalStmt->execute([$schoolYear]);
            $total = $totalStmt->fetchColumn() ?? 0;

            $byMethod = $pdo->prepare(
                "SELECT paymentMethod, SUM(amount) AS total, COUNT(*) AS count
                 FROM payments WHERE schoolYear = ? AND status = 'POSTED'
                 GROUP BY paymentMethod ORDER BY total DESC"
            );
            $byMethod->execute([$schoolYear]);

            $outstanding = $pdo->prepare(
                "SELECT COUNT(*) AS students,
                        SUM(assessed - paid) AS balance
                 FROM (
                   SELECT sb.studentId,
                     SUM(sb.netAmount) AS assessed,
                     COALESCE((SELECT SUM(amount) FROM payments p
                               WHERE p.studentId = sb.studentId
                                 AND p.schoolYear = sb.schoolYear
                                 AND p.status = 'POSTED'), 0) AS paid
                   FROM student_billing sb WHERE sb.schoolYear = ?
                   GROUP BY sb.studentId, sb.schoolYear
                   HAVING assessed > paid
                 ) t"
            );
            $outstanding->execute([$schoolYear]);

            echo json_encode([
                'totalCollection' => (float)$total,
                'byMethod'        => $byMethod->fetchAll(),
                'outstanding'     => $outstanding->fetch(),
            ]);
            exit;
        }

        echo json_encode([]);
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_fee_type') {
            requireApiUser(['ADMIN']);
            $name = trim((string)($data['name'] ?? ''));
            $schoolYear = trim((string)($data['schoolYear'] ?? ''));
            if (!$name || !$schoolYear) {
                http_response_code(400); echo json_encode(['error' => 'name and schoolYear required']); exit;
            }
            $id = trim((string)($data['id'] ?? '')) ?: ('ft-' . uniqid());
            $pdo->prepare(
                "INSERT INTO fee_types (id, name, amount, gradeLevel, schoolYear, isRequired, isActive, sortOrder)
                 VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                 ON DUPLICATE KEY UPDATE name=VALUES(name), amount=VALUES(amount),
                   gradeLevel=VALUES(gradeLevel), isRequired=VALUES(isRequired), sortOrder=VALUES(sortOrder)"
            )->execute([
                $id, $name, (float)($data['amount'] ?? 0),
                $data['gradeLevel'] ?? null, $schoolYear,
                !empty($data['isRequired']) ? 1 : 0,
                (int)($data['sortOrder'] ?? 0),
            ]);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'assess_student') {
            $studentId  = trim((string)($data['studentId'] ?? ''));
            $feeTypeId  = trim((string)($data['feeTypeId'] ?? ''));
            $schoolYear = trim((string)($data['schoolYear'] ?? ''));
            if (!$studentId || !$feeTypeId || !$schoolYear) {
                http_response_code(400); echo json_encode(['error' => 'studentId, feeTypeId, schoolYear required']); exit;
            }
            // Load fee type
            $ft = $pdo->prepare("SELECT amount FROM fee_types WHERE id = ? AND schoolYear = ?");
            $ft->execute([$feeTypeId, $schoolYear]);
            $ftRow = $ft->fetch();
            if (!$ftRow) { http_response_code(404); echo json_encode(['error' => 'Fee type not found']); exit; }

            $id = 'sb-' . substr(md5($studentId . $feeTypeId . $schoolYear), 0, 20);
            $pdo->prepare(
                "INSERT INTO student_billing (id, studentId, schoolYear, feeTypeId, assessedAmount, discount, discountReason, netAmount)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE assessedAmount=VALUES(assessedAmount),
                   discount=VALUES(discount), discountReason=VALUES(discountReason),
                   netAmount=VALUES(netAmount)"
            )->execute([
                $id, $studentId, $schoolYear, $feeTypeId,
                (float)($data['assessedAmount'] ?? $ftRow['amount']),
                (float)($data['discount'] ?? 0),
                $data['discountReason'] ?? null,
                (float)($data['assessedAmount'] ?? $ftRow['amount']) - (float)($data['discount'] ?? 0),
            ]);
            logAuditEvent('ASSESS', 'BILLING', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'post_payment') {
            $studentId  = trim((string)($data['studentId'] ?? ''));
            $schoolYear = trim((string)($data['schoolYear'] ?? ''));
            $amount     = (float)($data['amount'] ?? 0);
            if (!$studentId || !$schoolYear || $amount <= 0) {
                http_response_code(400); echo json_encode(['error' => 'studentId, schoolYear, and positive amount required']); exit;
            }
            $id = 'pay-' . uniqid();
            $pdo->prepare(
                "INSERT INTO payments (id, studentId, schoolYear, amount, paymentDate, paymentMethod, referenceNo, receiptNo, billingId, notes, receivedBy)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            )->execute([
                $id, $studentId, $schoolYear, $amount,
                $data['paymentDate'] ?? date('Y-m-d'),
                $data['paymentMethod'] ?? 'CASH',
                $data['referenceNo'] ?? null,
                $data['receiptNo'] ?? null,
                $data['billingId'] ?? null,
                $data['notes'] ?? null,
                $user['id'],
            ]);
            logAuditEvent('POST_PAYMENT', 'PAYMENT', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'void_payment') {
            requireApiUser(['ADMIN','ACCOUNTING']);
            $id = trim((string)($data['id'] ?? ''));
            if (!$id) { http_response_code(400); echo json_encode(['error' => 'id required']); exit; }
            $pdo->prepare(
                "UPDATE payments SET status='VOID', voidReason=? WHERE id=?"
            )->execute([$data['reason'] ?? null, $id]);
            logAuditEvent('VOID_PAYMENT', 'PAYMENT', $id);
            echo json_encode(['success' => true]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
