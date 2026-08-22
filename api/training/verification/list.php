<?php
// =========================================================
// NMU TRAINING — List External Verification Requests
// Access: Admin and Trainers
// Includes all external trainees (ITI, NTI, DEPI, and Custom)
// =========================================================

require_once __DIR__ . '/../../config.php';

$caller = requireTrainer();
$courseId = isset($_GET['course_id']) ? resolveCourseId($_GET['course_id']) : 0;
$statusFilter = isset($_GET['status']) ? trim($_GET['status']) : '';

$db = db();

try {
    $sql = "
        SELECT te.id AS enrollment_id, te.course_id, te.trainee_id,
               COALESCE(p.name, te.custom_provider_name, 'External Training Provider') AS provider_name,
               COALESCE(p.name_ar, te.custom_provider_name, 'جهة تدريب خارجية') AS provider_name_ar,
               COALESCE(p.website_url, te.custom_provider_website) AS custom_provider_website,
               COALESCE(p.linkedin_url, te.custom_provider_linkedin) AS custom_provider_linkedin,
               p.is_contracted AS provider_is_contracted,
               COALESCE(NULLIF(TRIM(te.verification_doc_url), ''), NULLIF(TRIM(u.verification_doc_url), '')) AS verification_doc_url, 
               COALESCE(NULLIF(TRIM(te.verification_status), ''), NULLIF(TRIM(u.verification_status), ''), 'pending') AS verification_status, 
               COALESCE(NULLIF(TRIM(te.verification_feedback), ''), NULLIF(TRIM(u.verification_feedback), '')) AS verification_feedback,
               te.verification_reviewed_at,
               COALESCE(NULLIF(TRIM(te.training_start_date), ''), NULLIF(TRIM(u.training_start_date), '')) AS training_start_date,
               COALESCE(NULLIF(TRIM(te.final_track), ''), NULLIF(TRIM(u.final_track), '')) AS final_track,
               tc.name AS course_name,
               u.full_name AS trainee_name, COALESCE(u.student_id, u.academic_id) AS student_id, u.email AS trainee_email, u.major,
               u_rev.full_name AS reviewer_name
        FROM trainee_enrollments te
        JOIN users u ON te.trainee_id = u.id
        JOIN training_courses tc ON te.course_id = tc.id
        LEFT JOIN external_training_providers p ON te.provider_id = p.id
        LEFT JOIN users u_rev ON te.verification_reviewed_by = u_rev.id
        WHERE (te.training_type = 'external' OR te.provider_id IS NOT NULL OR te.custom_provider_name IS NOT NULL OR tc.course_type IN ('external', 'both') OR te.verification_doc_url IS NOT NULL OR u.verification_doc_url IS NOT NULL OR u.training_start_date IS NOT NULL)
    ";
    $params = [];

    if ($courseId > 0) {
        $sql .= " AND te.course_id = ?";
        $params[] = $courseId;
    }

    if (!empty($statusFilter)) {
        $sql .= " AND COALESCE(te.verification_status, u.verification_status, 'pending') = ?";
        $params[] = $statusFilter;
    }

    $sql .= " ORDER BY 
        CASE 
            WHEN COALESCE(te.verification_status, u.verification_status, 'pending') = 'pending' AND (te.verification_doc_url IS NOT NULL OR u.verification_doc_url IS NOT NULL) THEN 0 
            WHEN COALESCE(te.verification_status, u.verification_status, 'pending') = 'pending' THEN 1
            WHEN COALESCE(te.verification_status, u.verification_status, 'pending') = 'approved' THEN 2 
            ELSE 3 
        END, 
        te.enrolled_at DESC";

    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $requests = $stmt->fetchAll();

    foreach ($requests as &$r) {
        $r['trainee_id'] = getUserUuid((int)$r['trainee_id']);
        $r['course_id']  = getCourseUuid((int)$r['course_id']);
    }
    unset($r);

    respond([
        'success' => true,
        'verifications' => $requests
    ]);
} catch (Throwable $e) {
    respondError('Database error: ' . $e->getMessage(), 500);
}
