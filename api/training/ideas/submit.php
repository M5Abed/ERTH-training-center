<?php
// =========================================================
// NMU TRAINING — Submit or Update Trainee Idea
// Access: Trainee
// Enforces: Enrolled trainees only, single project per course,
//           and syncs project teammates (training_idea_members)
// =========================================================

require_once __DIR__ . '/../../config.php';

$user = requireRole(['trainee', 'trainer', 'admin']);
$uid = (int) $user['id'];
$role = strtolower($user['role'] ?? '');
$isAdmin = (bool) ($user['is_admin'] || $role === 'admin');
$isEvaluator = (bool) ($isAdmin || $role === 'trainer');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respondError('Method not allowed', 405);
}

$data = body();
$courseId       = resolveCourseId($data['course_id'] ?? 0);
$title          = sanitizeString($data['title'] ?? '');
$description    = sanitizeString($data['description'] ?? '');
$techStack      = sanitizeString($data['tech_stack'] ?? '');
$problemStmt    = sanitizeString($data['problem_statement'] ?? '');
$expectedOutput = sanitizeString($data['expected_output'] ?? '');
$customProposal = $data['proposal_json'] ?? null;

$rawTeammateIds = $data['teammate_ids'] ?? [];
if (!is_array($rawTeammateIds)) {
    $rawTeammateIds = [];
}

// Clean and deduplicate teammate IDs (Max 4 teammates + 1 leader = 5 total)
$teammateIds = [];
foreach ($rawTeammateIds as $tId) {
    $id = resolveUserId($tId);
    if ($id > 0 && $id !== $uid && !in_array($id, $teammateIds, true)) {
        $teammateIds[] = $id;
    }
}
$teammateIds = array_slice($teammateIds, 0, 4);

$isDraft = !empty($data['is_draft']) || (isset($data['status']) && strtolower($data['status']) === 'draft');
$targetStatus = $isDraft ? 'draft' : 'submitted';

if (!$isDraft) {
    if (!$courseId || !$title || !$description) {
        respondError('Course ID, title, and description are required');
    }
} else {
    if (!$courseId) {
        respondError('Course ID is required');
    }
    if (!$title) {
        $title = 'Project Draft';
    }
    if (!$description) {
        $description = 'Project Draft in progress';
    }
}

$db = db();

// Verify course exists
$cStmt = $db->prepare("SELECT id, name FROM training_courses WHERE id = ?");
$cStmt->execute([$courseId]);
$course = $cStmt->fetch();
if (!$course) {
    respondError('Invalid or non-existent course selected');
}
$courseName = $course['name'] ?? 'Training Course';

// Ensure submitter is enrolled in the course (auto-enroll if needed)
if (!$isEvaluator) {
    $enr = $db->prepare("SELECT id FROM trainee_enrollments WHERE trainee_id = ? AND course_id = ?");
    $enr->execute([$uid, $courseId]);
    if (!$enr->fetch()) {
        try {
            $autoEnr = $db->prepare("
                INSERT INTO trainee_enrollments (course_id, trainee_id, training_type, source)
                VALUES (?, ?, 'internal', 'idea_submission')
            ");
            $autoEnr->execute([$courseId, $uid]);
        } catch (Throwable $e) {}
    }
}

// Check if submitter already owns an idea for this course
$fStmt = $db->prepare("SELECT id, status, proposal_json FROM training_ideas WHERE owner_id = ? AND course_id = ?");
$fStmt->execute([$uid, $courseId]);
$existingRow = $fStmt->fetch();
$existingIdeaId = $existingRow ? (int) $existingRow['id'] : 0;
$existingStatus = strtolower($existingRow['status'] ?? '');
$existingProposalJson = $existingRow['proposal_json'] ?? null;

// Check if submitter is already in another team as a member for THIS course
$mSql = "
    SELECT ti.id, ti.title, tim.role, tc.name AS course_name
    FROM training_idea_members tim
    JOIN training_ideas ti ON tim.idea_id = ti.id
    LEFT JOIN training_courses tc ON ti.course_id = tc.id
    WHERE tim.user_id = ? AND tim.role = 'member' AND ti.status != 'rejected' AND ti.course_id = ?
";
$mParams = [$uid, $courseId];
if ($existingIdeaId) {
    $mSql .= " AND ti.id != ?";
    $mParams[] = $existingIdeaId;
}
$mStmt = $db->prepare($mSql);
$mStmt->execute($mParams);
$existingMemberRow = $mStmt->fetch();
if ($existingMemberRow) {
    respondError("You are already enrolled as a team member in project ('" . ($existingMemberRow['title'] ?: 'Project') . "'). You cannot submit another project.");
}

if ($existingIdeaId && ($existingStatus === 'approved' || $existingStatus === 'completed') && !$isAdmin) {
    respondError("This project idea has been officially approved by the supervisor and cannot be modified. You can only add team members or upload files until training is complete.", 403);
}

// Check if an idea with the same title is already taken across the entire platform (Global Constraint)
if (!$isDraft && !empty($title)) {
    $dupSql = "
        SELECT id, title, owner_id 
        FROM training_ideas 
        WHERE LOWER(TRIM(title)) = LOWER(TRIM(?))
          AND status != 'rejected'
          AND owner_id != ?" . ($existingIdeaId ? " AND id != ?" : "");
    $dupParams = $existingIdeaId ? [$title, $uid, $existingIdeaId] : [$title, $uid];
    $dupCheck = $db->prepare($dupSql);
    $dupCheck->execute($dupParams);
    $alreadyExists = $dupCheck->fetch();
    if ($alreadyExists) {
        respondError("This project title/idea has already been chosen by another team on the platform. Please choose or submit a distinct project title.", 409);
    }
}

// Validate all selected teammates
if (!empty($teammateIds)) {
    if (count($teammateIds) > 4) {
        respondError("A team cannot exceed 5 members (1 leader + 4 teammates).");
    }
    foreach ($teammateIds as $tId) {
        // 1. Teammate user existence
        $uStmt = $db->prepare("SELECT id, full_name, email, student_id FROM users WHERE id = ?");
        $uStmt->execute([$tId]);
        $teammateUser = $uStmt->fetch();
        if (!$teammateUser) {
            respondError("Selected teammate ID $tId not found");
        }
        $tName = $teammateUser['full_name'] ?: ($teammateUser['email'] ?: ($teammateUser['student_id'] ?: 'Student #' . $tId));

        // 2. Teammate enrollment check / auto-enroll
        if (!$isAdmin) {
            $teStmt = $db->prepare("SELECT id FROM trainee_enrollments WHERE trainee_id = ? AND course_id = ?");
            $teStmt->execute([$tId, $courseId]);
            if (!$teStmt->fetch()) {
                try {
                    $autoTe = $db->prepare("
                        INSERT INTO trainee_enrollments (course_id, trainee_id, training_type, source)
                        VALUES (?, ?, 'internal', 'team_assignment')
                    ");
                    $autoTe->execute([$courseId, $tId]);
                } catch (Throwable $e) {}
            }
        }

        // 3. Teammate is not leader of another active project in this course
        $tOwnSql = "SELECT id, title FROM training_ideas WHERE owner_id = ? AND status != 'rejected' AND course_id = ?" . ($existingIdeaId ? " AND id != ?" : "");
        $tOwnParams = $existingIdeaId ? [$tId, $courseId, $existingIdeaId] : [$tId, $courseId];
        $tOwnStmt = $db->prepare($tOwnSql);
        $tOwnStmt->execute($tOwnParams);
        $tOwnRow = $tOwnStmt->fetch();
        if ($tOwnRow) {
            respondError("Student '$tName' is already the leader of another project ('" . ($tOwnRow['title'] ?: 'Project') . "').");
        }

        // 4. Teammate is not already a member of another active project in this course
        $tMemSql = "
            SELECT ti.id, ti.title 
            FROM training_idea_members tim
            JOIN training_ideas ti ON tim.idea_id = ti.id
            WHERE tim.user_id = ? AND tim.role = 'member' AND ti.status != 'rejected' AND ti.course_id = ?" . ($existingIdeaId ? " AND ti.id != ?" : "");
        $tMemParams = $existingIdeaId ? [$tId, $courseId, $existingIdeaId] : [$tId, $courseId];
        $tMemStmt = $db->prepare($tMemSql);
        $tMemStmt->execute($tMemParams);
        $tMemRow = $tMemStmt->fetch();
        if ($tMemRow) {
            respondError("Student '$tName' is already a team member in another project ('" . ($tMemRow['title'] ?: 'Project') . "').");
        }
    }
}

// ── Prepare structured proposal_json ──────────────────────────────────────────
$finalProposalJson = null;
if (!empty($customProposal) && is_array($customProposal)) {
    $finalProposalJson = json_encode($customProposal, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
} elseif (!empty($existingProposalJson)) {
    // Keep existing sections, update title/desc if needed
    $decoded = json_decode($existingProposalJson, true);
    if (is_array($decoded)) {
        $decoded['project_title'] = $title;
        $finalProposalJson = json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    }
}

if (!$finalProposalJson) {
    // Generate standard 7-section structure for custom idea
    $today = date('d / m / Y');
    $sections = [
        ['key' => 'abstract',                'title' => 'Abstract',                 'content' => $description, 'source' => 'user_input'],
        ['key' => 'introduction_background', 'title' => 'Introduction & Background', 'content' => "This university training project focuses on $title within $courseName. It introduces modern, localized software and engineering methods to solve practical challenges.", 'source' => 'user_input'],
        ['key' => 'problem_definition',      'title' => 'Problem Definition',      'content' => $problemStmt ?: "Manual and legacy operations lack automation and real-time efficiency. This project addresses these constraints through a purpose-built system.", 'source' => 'user_input'],
        ['key' => 'objectives_scope',        'title' => 'Objectives & Scope',        'content' => "In scope: Design and implementation of core $title capabilities; verification with test datasets. Out of scope: proprietary hardware modifications.", 'source' => 'user_input'],
        ['key' => 'related_work',            'title' => 'Related Work',            'content' => "Existing commercial alternatives either incur recurring cloud latency or require proprietary infrastructure. The proposed system provides a reliable, open-source pipeline.", 'source' => 'user_input'],
        ['key' => 'methodology',             'title' => 'Proposed Methodology',     'content' => "The technical approach follows structured phases: requirements modeling, modular component engineering using " . ($techStack ?: 'modern frameworks') . ", and empirical testing.", 'source' => 'user_input'],
        ['key' => 'expected_system_design',  'title' => 'Expected System Design',  'content' => "Input acquisition -> Processing and business logic modules -> Output display and data persistence.", 'source' => 'user_input'],
    ];

    $uName = $user['full_name'] ?: ($user['username'] ?: 'Student');

    // Determine category based on course track or content
    $courseCategory = 'custom';
    if (!empty($course['category'])) {
        $courseCatLower = strtolower($course['category']);
        if (strpos($courseCatLower, 'robot') !== false || strpos($courseCatLower, 'yanshee') !== false || strpos($courseCatLower, 'nao') !== false) {
            $courseCategory = 'robotics';
        } elseif (strpos($courseCatLower, 'software') !== false || strpos($courseCatLower, 'ai') !== false) {
            $courseCategory = 'software';
        } else {
            $courseCategory = trim($course['category']);
        }
    }

    $struct = [
        'source'        => 'custom_user',
        'project_title' => $title,
        'category'      => $courseCategory,
        'sections'      => $sections,
        'team' => [
            'leader'      => $uName,
            'members'     => [],
            'all_members' => [$uName],
            'course'      => $courseName,
            'date'        => $today,
        ],
        'generated_at'  => date('c'),
    ];
    $finalProposalJson = json_encode($struct, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
}

// Perform atomic insert/update and team member synchronization
try {
    $db->beginTransaction();

    // Check existing columns
    $tiCols = $db->query("SHOW COLUMNS FROM training_ideas")->fetchAll(PDO::FETCH_COLUMN);
    $hasTitleEn = in_array('title_en', $tiCols, true);
    $hasDescEn  = in_array('description_en', $tiCols, true);
    $hasUuid    = in_array('uuid', $tiCols, true);

    if ($existingIdeaId) {
        $ideaId = $existingIdeaId;
        $sql = "
            UPDATE training_ideas 
            SET title             = ?,
                description       = ?,
                tech_stack        = ?,
                problem_statement = ?,
                expected_output   = ?,
                proposal_json     = ?,
                status            = ?,
                feedback          = NULL,
                reviewed_by       = NULL,
                reviewed_at       = NULL,
                updated_at        = NOW()
        ";
        $params = [
            $title,
            $description,
            $techStack ?: null,
            $problemStmt ?: null,
            $expectedOutput ?: null,
            $finalProposalJson,
            $targetStatus,
        ];
        if ($hasTitleEn) {
            $sql .= ", title_en = ?";
            $params[] = $title;
        }
        if ($hasDescEn) {
            $sql .= ", description_en = ?";
            $params[] = $description;
        }
        $sql .= " WHERE id = ?";
        $params[] = $ideaId;

        $uStmt = $db->prepare($sql);
        $uStmt->execute($params);
    } else {
        $fields = ['owner_id', 'course_id', 'title', 'description', 'tech_stack', 'problem_statement', 'expected_output', 'proposal_json', 'status'];
        $placeholders = ['?', '?', '?', '?', '?', '?', '?', '?', '?'];
        $params = [
            $uid,
            $courseId,
            $title,
            $description,
            $techStack ?: null,
            $problemStmt ?: null,
            $expectedOutput ?: null,
            $finalProposalJson,
            $targetStatus,
        ];
        if ($hasUuid) {
            $newUuid = generateUuidV4();
            $fields[] = 'uuid';
            $placeholders[] = '?';
            $params[] = $newUuid;
        }
        if ($hasTitleEn) {
            $fields[] = 'title_en';
            $placeholders[] = '?';
            $params[] = $title;
        }
        if ($hasDescEn) {
            $fields[] = 'description_en';
            $placeholders[] = '?';
            $params[] = $description;
        }

        $sql = "INSERT INTO training_ideas (" . implode(', ', $fields) . ") VALUES (" . implode(', ', $placeholders) . ")";
        $iStmt = $db->prepare($sql);
        $iStmt->execute($params);
        $ideaId = (int) $db->lastInsertId();
    }

    // Sync team members
    $delMembers = $db->prepare("DELETE FROM training_idea_members WHERE idea_id = ?");
    $delMembers->execute([$ideaId]);

    // Insert Leader
    $insMember = $db->prepare("INSERT INTO training_idea_members (idea_id, user_id, role) VALUES (?, ?, ?)");
    $insMember->execute([$ideaId, $uid, 'leader']);

    // Insert Members
    foreach ($teammateIds as $tId) {
        $insMember->execute([$ideaId, $tId, 'member']);
    }

    $db->commit();

    $ideaUuid = getIdeaUuid($ideaId);

    respond([
        'success' => true,
        'message' => $isDraft ? 'Project draft saved successfully' : 'Project proposal submitted successfully',
        'idea_id' => $ideaUuid,
        'id'      => $ideaUuid,
        'status'  => $targetStatus
    ]);

} catch (Throwable $e) {
    if ($db->inTransaction()) {
        $db->rollBack();
    }
    respondError('Server error while saving project idea: ' . $e->getMessage(), 500);
}
