<?php
// =========================================================
// NMU TRAINING — Delete Account (Disabled)
// University academic accounts cannot be deleted by students.
// =========================================================

require_once __DIR__ . '/../config.php';

respondError('Account self-deletion is disabled for university academic and training records. Please contact the NMU training administration.', 403);
