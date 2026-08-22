<?php
require_once __DIR__ . '/../config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db = db();

// Ensure required columns exist on users and trainee_enrollments
try { $db->exec("ALTER TABLE users ADD COLUMN training_start_date DATE NULL"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE users ADD COLUMN final_track VARCHAR(255) NULL"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE users ADD COLUMN verification_doc_url TEXT NULL"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE users ADD COLUMN verification_status VARCHAR(50) DEFAULT 'pending'"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE users ADD COLUMN verification_feedback TEXT NULL"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE trainee_enrollments ADD COLUMN training_start_date DATE NULL"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE trainee_enrollments ADD COLUMN custom_provider_name VARCHAR(255) NULL"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE trainee_enrollments ADD COLUMN custom_provider_website VARCHAR(255) NULL"); } catch (Throwable $e) {}
try { $db->exec("ALTER TABLE trainee_enrollments ADD COLUMN custom_provider_linkedin VARCHAR(255) NULL"); } catch (Throwable $e) {}

if ($method === 'GET') {
    $reqId = isset($_GET['id']) ? trim($_GET['id']) : null;
    if ($reqId === 'undefined' || $reqId === 'null' || $reqId === '') {
        $reqId = null;
    }

    $uid = null;
    try {
        $uid = requireSession();
    } catch (Throwable $e) {
        if (!empty($_SERVER['HTTP_X_USER_ID'])) {
            $uid = resolveUserId($_SERVER['HTTP_X_USER_ID']);
        }
    }

    $targetId = $reqId ? resolveUserId($reqId) : $uid;
    if (!$targetId) {
        respondError('Authentication required', 401);
    }

    $stmt = $db->prepare("
        SELECT u.id, u.uuid, u.email, u.full_name, u.student_id, u.academic_id,
               u.academic_year, u.major, u.department, u.final_track, u.training_start_date,
               u.verification_doc_url, u.verification_status, u.verification_feedback,
               u.role, u.is_admin, u.approval_status, u.email_verified, u.created_at
        FROM users u
        WHERE u.id = ?
    ");
    $stmt->execute([$targetId]);
    $user = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$user) {
        respondError('User not found', 404);
    }

    $rawUserId = (int)$user['id'];
    $isSelf = ($uid === $rawUserId || !$uid);

    // Fetch active enrollments with provider & verification details
    $enrStmt = $db->prepare("
        SELECT te.id AS enrollment_id,
               te.course_id,
               tc.name AS course_name,
               tc.course_type,
               COALESCE(te.training_type, 'internal') AS training_type,
               COALESCE(te.final_track, u.final_track) AS final_track,
               COALESCE(te.training_start_date, u.training_start_date) AS training_start_date,
               te.provider_id,
               p.name AS provider_name,
               p.name_ar AS provider_name_ar,
               p.is_contracted AS provider_is_contracted,
               COALESCE(p.website_url, te.custom_provider_website) AS provider_website,
               COALESCE(p.linkedin_url, te.custom_provider_linkedin) AS provider_linkedin,
               te.custom_provider_name,
               te.custom_provider_website,
               te.custom_provider_linkedin,
               COALESCE(te.verification_doc_url, u.verification_doc_url) AS verification_doc_url,
               COALESCE(te.verification_status, u.verification_status, 'pending') AS verification_status,
               COALESCE(te.verification_feedback, u.verification_feedback) AS verification_feedback,
               te.verification_reviewed_at,
               te.technical_track_confirmed,
               te.enrolled_at
        FROM trainee_enrollments te
        JOIN training_courses tc ON te.course_id = tc.id
        LEFT JOIN users u ON te.trainee_id = u.id
        LEFT JOIN external_training_providers p ON te.provider_id = p.id
        WHERE te.trainee_id = ?
        ORDER BY (te.verification_doc_url IS NOT NULL) DESC, te.enrolled_at DESC
    ");
    $enrStmt->execute([$rawUserId]);
    $enrollments = $enrStmt->fetchAll(PDO::FETCH_ASSOC);

    foreach ($enrollments as &$enr) {
        $enr['course_id'] = getCourseUuid((int)$enr['course_id']);
    }
    unset($enr);

    $user['enrollments'] = $enrollments;

    // Determine if trainee is external vs internal
    $isExternal = false;
    $primaryExternal = null;

    foreach ($enrollments as $e) {
        $courseType = strtolower(trim($e['course_type'] ?? ''));
        $trainingType = strtolower(trim($e['training_type'] ?? ''));
        $isCourseExt = ($courseType === 'external');
        $isTypeExt = ($trainingType === 'external');
        $hasExtProvider = (!empty($e['provider_id']) || !empty($e['custom_provider_name']));

        // Internal courses are strictly internal
        if ($courseType === 'internal') {
            continue;
        }

        // An enrollment is external if the course is dedicated external OR student is designated external with provider details
        if ($isCourseExt || ($isTypeExt && $hasExtProvider)) {
            $isExternal = true;
            if (!empty($e['verification_doc_url']) || !$primaryExternal) {
                $primaryExternal = $e;
            }
        }
    }

    $user['is_external'] = $isExternal;
    $user['training_type'] = $isExternal ? 'external' : 'internal';
    $user['active_training'] = $primaryExternal;

    if ($isExternal && $primaryExternal) {
        $startDate = $user['training_start_date'] ?? ($primaryExternal['training_start_date'] ?? null);
        $docUrl = $user['verification_doc_url'] ?: ($primaryExternal['verification_doc_url'] ?? null);
        $verifStatus = $user['verification_status'] ?: ($primaryExternal['verification_status'] ?? 'pending');
        $verifFeedback = $user['verification_feedback'] ?: ($primaryExternal['verification_feedback'] ?? null);

        $user['training_start_date'] = $startDate;
        $user['verification_doc_url'] = $docUrl;
        $user['verification_status'] = $verifStatus;
        $user['verification_feedback'] = $verifFeedback;

        $primaryExternal['training_start_date'] = $startDate;
        $primaryExternal['verification_doc_url'] = $docUrl;
        $primaryExternal['verification_status'] = $verifStatus;
        $primaryExternal['verification_feedback'] = $verifFeedback;
        $user['active_training'] = $primaryExternal;
    }

    // Fetch official external providers list for selection (auto-seed if empty)
    try {
        $providers = $db->query("
            SELECT id, name, name_ar, website_url, linkedin_url, is_contracted
            FROM external_training_providers
            ORDER BY is_contracted DESC, id ASC
        ")->fetchAll(PDO::FETCH_ASSOC);

        if (empty($providers)) {
            $db->exec("
                INSERT IGNORE INTO external_training_providers (id, name, name_ar, website_url, linkedin_url, is_contracted, status)
                VALUES 
                (1, 'Information Technology Institute (ITI)', 'معهد تكنولوجيا المعلومات (ITI)', 'https://iti.gov.eg', 'https://www.linkedin.com/school/information-technology-institute-iti/', 1, 'active'),
                (2, 'National Telecommunication Institute (NTI)', 'المعهد القومي للاتصالات (NTI)', 'https://nti.sci.eg', 'https://www.linkedin.com/school/national-telecommunication-institute/', 1, 'active'),
                (3, 'Creativa Innovation Hubs', 'مراكز إبداع مصر الرقمية (Creativa)', 'https://creativa.gov.eg', 'https://www.linkedin.com/company/creativa-hubs/', 1, 'active'),
                (4, 'Digital Egypt Pioneers Initiative (DEPI)', 'مبادرة رواد مصر الرقمية (DEPI)', 'https://depi.gov.eg', 'https://www.linkedin.com/company/digital-egypt-pioneers-initiative-depi/', 1, 'active')
            ");
            $providers = $db->query("
                SELECT id, name, name_ar, website_url, linkedin_url, is_contracted
                FROM external_training_providers
                ORDER BY is_contracted DESC, id ASC
            ")->fetchAll(PDO::FETCH_ASSOC);
        }
        $user['available_providers'] = $providers;
    } catch (Throwable $e) {
        $user['available_providers'] = [
            ['id' => 1, 'name' => 'Information Technology Institute (ITI)', 'name_ar' => 'معهد تكنولوجيا المعلومات (ITI)'],
            ['id' => 2, 'name' => 'National Telecommunication Institute (NTI)', 'name_ar' => 'المعهد القومي للاتصالات (NTI)'],
            ['id' => 3, 'name' => 'Creativa Innovation Hubs', 'name_ar' => 'مراكز إبداع مصر الرقمية (Creativa)'],
            ['id' => 4, 'name' => 'Digital Egypt Pioneers Initiative (DEPI)', 'name_ar' => 'مبادرة رواد مصر الرقمية (DEPI)']
        ];
    }

    $sanitizedUser = sanitizeUserResponse($user, $isSelf);
    if (!$isSelf) {
        unset($sanitizedUser['student_id']);
    }

    respond($sanitizedUser);

} elseif ($method === 'POST') {
    $uid = null;
    try {
        $uid = requireSession();
    } catch (Throwable $e) {
        if (!empty($_SERVER['HTTP_X_USER_ID'])) {
            $uid = resolveUserId($_SERVER['HTTP_X_USER_ID']);
        }
    }

    if (!$uid) {
        respondError('Authentication required', 401);
    }

    $data = body();

    // 1. Sync training_start_date to users and trainee_enrollments
    if (array_key_exists('training_start_date', $data)) {
        $stDate = !empty($data['training_start_date']) ? trim((string)$data['training_start_date']) : null;
        $db->prepare("UPDATE users SET training_start_date = ? WHERE id = ?")->execute([$stDate, $uid]);
        $db->prepare("UPDATE trainee_enrollments SET training_start_date = ? WHERE trainee_id = ?")->execute([$stDate, $uid]);
    }

    // 2. Sync final_track to users and trainee_enrollments
    if (array_key_exists('final_track', $data)) {
        $fTrack = !empty($data['final_track']) ? trim((string)$data['final_track']) : null;
        $db->prepare("UPDATE users SET final_track = ? WHERE id = ?")->execute([$fTrack, $uid]);
        $db->prepare("UPDATE trainee_enrollments SET final_track = ? WHERE trainee_id = ?")->execute([$fTrack, $uid]);
    }

    // 3. Provider details update on trainee_enrollments
    $hasProviderUpdates = array_key_exists('provider_id', $data) ||
                          array_key_exists('custom_provider_name', $data) ||
                          array_key_exists('custom_provider_website', $data) ||
                          array_key_exists('custom_provider_linkedin', $data);

    if ($hasProviderUpdates) {
        $courseId = !empty($data['course_id']) ? resolveCourseId($data['course_id']) : null;
        
        $targetEnrollmentId = null;
        if ($courseId) {
            $eStmt = $db->prepare("SELECT id FROM trainee_enrollments WHERE trainee_id = ? AND course_id = ?");
            $eStmt->execute([$uid, $courseId]);
            $targetEnrollmentId = $eStmt->fetchColumn();
        } else {
            $eStmt = $db->prepare("SELECT id FROM trainee_enrollments WHERE trainee_id = ? ORDER BY enrolled_at DESC LIMIT 1");
            $eStmt->execute([$uid]);
            $targetEnrollmentId = $eStmt->fetchColumn();
        }

        if ($targetEnrollmentId) {
            $enrSet  = [];
            $enrVals = [];

            if (array_key_exists('provider_id', $data)) {
                $pId = !empty($data['provider_id']) ? (int)$data['provider_id'] : null;
                $enrSet[]  = "provider_id = ?";
                $enrVals[] = $pId;
                if ($pId) {
                    $enrSet[] = "training_type = 'external'";
                }
            }
            if (array_key_exists('custom_provider_name', $data)) {
                $enrSet[]  = "custom_provider_name = ?";
                $enrVals[] = !empty($data['custom_provider_name']) ? trim($data['custom_provider_name']) : null;
                if (!empty($data['custom_provider_name'])) {
                    $enrSet[] = "training_type = 'external'";
                }
            }
            if (array_key_exists('custom_provider_website', $data)) {
                $enrSet[]  = "custom_provider_website = ?";
                $enrVals[] = !empty($data['custom_provider_website']) ? trim($data['custom_provider_website']) : null;
            }
            if (array_key_exists('custom_provider_linkedin', $data)) {
                $enrSet[]  = "custom_provider_linkedin = ?";
                $enrVals[] = !empty($data['custom_provider_linkedin']) ? trim($data['custom_provider_linkedin']) : null;
            }

            if (!empty($enrSet)) {
                $enrVals[] = (int)$targetEnrollmentId;
                $db->prepare("UPDATE trainee_enrollments SET " . implode(', ', $enrSet) . " WHERE id = ?")->execute($enrVals);
            }
        }
    }

    respond(['ok' => true, 'message' => 'Profile updated successfully']);
}
