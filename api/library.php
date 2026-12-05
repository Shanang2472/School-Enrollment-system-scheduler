<?php
header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { exit(0); }

require_once 'db.php';
require_once 'auth_helper.php';

$method = $_SERVER['REQUEST_METHOD'];
$user   = requireApiUser(['ADMIN','PRINCIPAL','LIBRARIAN','ADVISER']);

try {
    // ── GET ───────────────────────────────────────────────────────────────────
    if ($method === 'GET') {
        $resource = trim((string)($_GET['resource'] ?? 'books'));

        if ($resource === 'transactions') {
            $studentId = trim((string)($_GET['studentId'] ?? ''));
            $status    = trim((string)($_GET['status'] ?? ''));
            $sql = "SELECT lt.*, b.title AS bookTitle, b.author, b.isbn,
                           s.firstName, s.lastName
                    FROM library_transactions lt
                    JOIN library_books b ON b.id = lt.bookId
                    LEFT JOIN students s ON s.id = lt.studentId
                    WHERE 1=1";
            $params = [];
            if ($studentId !== '') { $sql .= " AND lt.studentId = ?"; $params[] = $studentId; }
            if ($status !== '')    { $sql .= " AND lt.status = ?";    $params[] = $status; }
            $sql .= " ORDER BY lt.createdAt DESC LIMIT 500";
            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            echo json_encode($stmt->fetchAll());
            exit;
        }

        // Books
        $search   = trim((string)($_GET['search'] ?? ''));
        $category = trim((string)($_GET['category'] ?? ''));
        $sql = "SELECT * FROM library_books WHERE isActive = 1";
        $params = [];
        if ($search !== '') {
            $sql .= " AND (title LIKE ? OR author LIKE ? OR isbn LIKE ?)";
            $like = '%' . $search . '%';
            $params = array_merge($params, [$like, $like, $like]);
        }
        if ($category !== '') { $sql .= " AND category = ?"; $params[] = $category; }
        $sql .= " ORDER BY title LIMIT 1000";
        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        echo json_encode($stmt->fetchAll());
        exit;
    }

    // ── POST ──────────────────────────────────────────────────────────────────
    if ($method === 'POST') {
        requireApiUser(['ADMIN','LIBRARIAN']);
        $data   = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = trim((string)($data['action'] ?? ''));

        if ($action === 'save_book') {
            $title = trim((string)($data['title'] ?? ''));
            if ($title === '') { http_response_code(400); echo json_encode(['error' => 'Title required']); exit; }
            $id = trim((string)($data['id'] ?? '')) ?: ('bk-' . uniqid());
            $copies = max(1, (int)($data['totalCopies'] ?? 1));
            $avail  = min($copies, max(0, (int)($data['availableCopies'] ?? $copies)));
            $pdo->prepare(
                "INSERT INTO library_books (id, title, author, isbn, publisher, publishedYear, category, callNumber, totalCopies, availableCopies)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE title=VALUES(title), author=VALUES(author), isbn=VALUES(isbn),
                   publisher=VALUES(publisher), publishedYear=VALUES(publishedYear), category=VALUES(category),
                   callNumber=VALUES(callNumber), totalCopies=VALUES(totalCopies)"
            )->execute([$id, $title, $data['author'] ?? null, $data['isbn'] ?? null,
                        $data['publisher'] ?? null, $data['publishedYear'] ?? null,
                        $data['category'] ?? null, $data['callNumber'] ?? null, $copies, $avail]);
            logAuditEvent('SAVE', 'LIBRARY_BOOK', $id);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'issue_book') {
            $bookId     = trim((string)($data['bookId'] ?? ''));
            $dueDate    = trim((string)($data['dueDate'] ?? ''));
            if (!$bookId || !$dueDate) { http_response_code(400); echo json_encode(['error' => 'bookId and dueDate required']); exit; }
            // Check availability
            $avail = $pdo->prepare("SELECT availableCopies FROM library_books WHERE id = ? AND isActive = 1");
            $avail->execute([$bookId]);
            $copies = $avail->fetchColumn();
            if ($copies === false || (int)$copies < 1) {
                http_response_code(409); echo json_encode(['error' => 'No available copies']); exit;
            }
            $id = 'lt-' . uniqid();
            $pdo->beginTransaction();
            $pdo->prepare(
                "INSERT INTO library_transactions (id, bookId, studentId, borrowerName, borrowedAt, dueDate, issuedBy)
                 VALUES (?, ?, ?, ?, CURDATE(), ?, ?)"
            )->execute([$id, $bookId, $data['studentId'] ?? null, $data['borrowerName'] ?? null, $dueDate, $user['id']]);
            $pdo->prepare("UPDATE library_books SET availableCopies = availableCopies - 1 WHERE id = ?")->execute([$bookId]);
            $pdo->commit();
            logAuditEvent('ISSUE', 'LIBRARY_BOOK', $bookId);
            echo json_encode(['success' => true, 'id' => $id]);
            exit;
        }

        if ($action === 'return_book') {
            $txId   = trim((string)($data['transactionId'] ?? ''));
            $status = strtoupper(trim((string)($data['status'] ?? 'RETURNED')));
            if (!$txId) { http_response_code(400); echo json_encode(['error' => 'transactionId required']); exit; }
            if (!in_array($status, ['RETURNED','LOST','DAMAGED'], true)) {
                http_response_code(400); echo json_encode(['error' => 'Invalid return status']); exit;
            }
            $tx = $pdo->prepare("SELECT bookId, status FROM library_transactions WHERE id = ?");
            $tx->execute([$txId]);
            $txRow = $tx->fetch();
            if (!$txRow || $txRow['status'] !== 'BORROWED') {
                http_response_code(409); echo json_encode(['error' => 'Transaction not found or already returned']); exit;
            }
            $pdo->beginTransaction();
            $pdo->prepare(
                "UPDATE library_transactions SET returnedAt = CURDATE(), status = ?, remarks = ? WHERE id = ?"
            )->execute([$status, $data['remarks'] ?? null, $txId]);
            if ($status === 'RETURNED') {
                $pdo->prepare("UPDATE library_books SET availableCopies = availableCopies + 1 WHERE id = ?")->execute([$txRow['bookId']]);
            }
            $pdo->commit();
            logAuditEvent('RETURN', 'LIBRARY_BOOK', $txRow['bookId']);
            echo json_encode(['success' => true]);
            exit;
        }

        // Delete book (soft)
        if ($action === 'delete_book') {
            $id = trim((string)($data['id'] ?? ''));
            if (!$id) { http_response_code(400); echo json_encode(['error' => 'id required']); exit; }
            $pdo->prepare("UPDATE library_books SET isActive = 0 WHERE id = ?")->execute([$id]);
            echo json_encode(['success' => true]);
            exit;
        }

        http_response_code(400); echo json_encode(['error' => 'Unknown action']);
    }

    http_response_code(405); echo json_encode(['error' => 'Method not allowed']);
} catch (Throwable $e) {
    if (isset($pdo) && $pdo->inTransaction()) $pdo->rollBack();
    http_response_code(500); echo json_encode(['error' => $e->getMessage()]);
}
