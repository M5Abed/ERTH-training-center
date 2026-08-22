<?php
require_once __DIR__ . '/../config.php';

$uid = (int) ($_SESSION['user_id'] ?? 0);
if (!$uid) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    if (preg_match('/Bearer\s+([a-zA-Z0-9_-]+)/i', $authHeader, $matches)) {
        $uid = resolveUserId($matches[1]);
    } elseif (!empty($_SERVER['HTTP_X_USER_ID'])) {
        $uid = resolveUserId($_SERVER['HTTP_X_USER_ID']);
    }
}

if (!$uid) {
    respond(['user' => null, 'session' => null]);
}
$_SESSION['user_id'] = $uid;
$stmt = db()->prepare("
    SELECT id, email, full_name, student_id, academic_id,
           academic_year, major, department, final_track, training_start_date,
           verification_doc_url, verification_status, verification_feedback,
           is_admin, role, approval_status, email_verified, created_at
    FROM users WHERE id = ?
");
$stmt->execute([$uid]);
$user = $stmt->fetch();

if (!$user) {
    session_destroy();
    respond(['user' => null, 'session' => null]);
}

$user = sanitizeUserResponse($user, true); // own session = isSelf

$user['needs_track_selection'] = false;
$user['pending_external_course'] = null;

if (($user['role'] ?? '') === 'trainee') {
    try {
        $eStmt = db()->prepare("
            SELECT te.id as enrollment_id, te.course_id, te.training_type, te.provider_id, te.track_id, te.technical_track_confirmed, 
                   te.custom_provider_name, te.custom_provider_website, te.custom_provider_linkedin, te.final_track, 
                   COALESCE(te.training_start_date, ?) as training_start_date,
                   COALESCE(te.verification_status, ?) as verification_status,
                   COALESCE(te.verification_doc_url, ?) as verification_doc_url,
                   COALESCE(te.verification_feedback, ?) as verification_feedback,
                   c.name as course_name, c.course_type,
                   p.name as provider_name, p.name_ar as provider_name_ar, p.website_url as provider_website, p.linkedin_url as provider_linkedin
            FROM trainee_enrollments te
            JOIN training_courses c ON c.id = te.course_id
            LEFT JOIN external_training_providers p ON p.id = te.provider_id
            WHERE te.trainee_id = ? 
              AND (c.course_type = 'external' OR (te.training_type = 'external' AND c.course_type != 'internal' AND (te.provider_id IS NOT NULL OR te.custom_provider_name IS NOT NULL)))
            ORDER BY (te.verification_doc_url IS NOT NULL) DESC, te.id DESC
        ");
        $eStmt->execute([
            $user['training_start_date'] ?? null,
            $user['verification_status'] ?? 'pending',
            $user['verification_doc_url'] ?? null,
            $user['verification_feedback'] ?? null,
            $uid
        ]);
        $externalEnrollments = $eStmt->fetchAll();

        $user['is_external'] = !empty($externalEnrollments);
        $user['training_type'] = !empty($externalEnrollments) ? 'external' : 'internal';
        $user['external_enrollment'] = $externalEnrollments[0] ?? null;
        if (!empty($externalEnrollments[0]['training_start_date'])) {
            $user['training_start_date'] = $externalEnrollments[0]['training_start_date'];
        }
        if (!empty($externalEnrollments[0]['verification_doc_url'])) {
            $user['verification_doc_url'] = $externalEnrollments[0]['verification_doc_url'];
            $user['verification_status'] = $externalEnrollments[0]['verification_status'] ?? 'pending';
            $user['verification_feedback'] = $externalEnrollments[0]['verification_feedback'] ?? null;
        }

        foreach ($externalEnrollments as $enr) {
            // Student needs to select technical track, provider/links, and started date
            $isConfirmed = !empty($enr['technical_track_confirmed']) && !empty($enr['final_track']) && !empty($enr['training_start_date']);
            if (!$isConfirmed) {
                $user['needs_track_selection'] = true;
                $user['pending_external_course'] = $enr;
                break;
            }
        }
    } catch (Throwable $e) {
        error_log("Session check external track error: " . $e->getMessage());
    }
}

respond(['user' => $user, 'session' => ['user' => $user]]);
