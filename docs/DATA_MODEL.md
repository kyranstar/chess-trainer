# Proposed storage schema (conceptual; refine with migration tests)

## Durable records
- `LearnerProfile(id, version, time_controls, training_minutes, preferences, imported_from)`.
- `Concept(id, taxonomy_path, objective, prereqs[], assessment_policy, content_refs[], revision)`.
- `ContentSource(id, provider, title, author, url, permission, license, version, access, verification)`.
- `Lesson(id, concept_id, source_id, mode: linked|local, duration, prerequisites[], license_state, authored_feedback_refs[], version)`.
- `Exercise(id, concept_ids[], source_id, source_position_fen, side_to_move, setup_moves[], accepted_moves_or_policy, solution_pv[], difficulty, verification_metadata, revision)`.
- `RepertoirePosition(key, canonical_fen, transposition_group)` and `RepertoireDecision(id, position_key, learner_side, response_edges[], acceptable_alternatives[], rationale_refs[], contexts[], reviewer_status)`.
- `TrainingAttempt(uuid, device_id, session_id, exercise_id, content_version, timestamp, first_move, attempt_sequence, hints, time_elapsed, unassisted_success, evaluation, scheduler_version)` (append-only).
- `ReviewState(item_id, algorithm_version, derived_state, last_event_uuid, next_due_at)` (rebuildable from attempts). Since review policy v3 (ADR-052) a position from the learner's own games is one item whichever exercise asked it: `item_id` is `pos:<game>:<ply>` and `ask` holds the exercise id it was last answered as; every other item keeps its exercise id.
- `Game(id, source, source_url, pgn, time_control, white, black, result, player_side, date, source_hash, imported_at)`.
- `GameAnalysis(game_id, engine_version, engine_parameters, positions_covered, analyzed_at, blunder_events[], tactical_opportunities[], evidence_id, analysis_version)`.
- `SkillObservation(uuid, concept_id, attempt_or_game_id, evidence_type, outcome, confidence, observed_at, skill_model_version)`.
- `CurriculumProgress(concept_id, stage, completed_lessons[], unseen_assessment_ids[], version)`.
- `ContentPack(id, schema_version, source_manifest, content_hash, bytes, build_date, source_licenses[])`.
- `BackupManifest(schema_version, exporter_version, export_time, item_counts, content_hashes)`.

## Accounts (ADR-063)
- On a device: one IndexedDB database per account, `chess-trainer:<uid>`; the database from before accounts (`chess-trainer`) is adopted by the admin only (`localStorage['ct.legacyOwner']`). Portable settings carry `stamp:<key>` rows `{ key, ts, deleted }`, written by a middleware; the backup's optional `settingStamps` section carries them.
- Since ADR-066 a guest (nobody signed in) has a database of their own, `chess-trainer:guest-<id>` (`localStorage['ct.guest']`, or the database named in `ct.guestDb`). At sign-in it becomes the account's (`ct.db.<uid>` names it) or is merged into the account's database and deleted; the guest's setting stamps are first set to 0 so the account's settings win (`src/account/device.ts`). `today.length` is a device setting and does not travel.
- Daily counts (ADR-066): `usage/{uid}_{dayNum}_{device}`, one row per person, device and local day: `{ uid, dayNum, day, device, since, guest, was?, answers, lessonSteps, started, finished, minutes, tour?, installed, platform, chesscom, v }` (`UsageDay` in `src/account/types.ts`; every field listed and bounded in the rules). `uid` is the account's id or a guest's anonymous Firebase id; `was` on an account's rows names the anonymous id the device had. On the device: `ct.tally.<dayNum>` (sessions, minutes, tour step), `ct.since`, `ct.sent.<row id>`, `ct.anon`.
- In Firestore: `admins/{email}`, `blocked/{email}` `{ email, at }` (replaces `invites`, ADR-066), `users/{uid}` `{ uid, email, name, chesscom, createdAt, lastSeenAt, appVersion, onboarded, copyAt }`, `users/{uid}/copy/manifest` `{ rev, chunks, bytes, sha256, exportTime, deviceId, appVersion, schemaVersion }` and `users/{uid}/copy/manifest/chunks/{i}` `{ rev, i, data }` (the gzipped backup in base64).

## Invariants
- New attempts are immutable; late sync or a retry cannot create duplicate UUIDs.
- Course link clicks are not completion evidence. Completion is user marked, with an independent quiz where possible.
- Keep source records even when a content pack is later removed; do not silently delete user history.
- Puzzle FEN and moves are validated; for Lichess puzzle CSV, the initial supplied move is opponent setup before solving—verify the exact source schema and test implementation.
- Chess end positions, promotions, threefold repetition and other rules delegated to the mature chess library.
- For an imported PGN, exact source identity plus content hash deduplicates repeated archive imports.
- Dashboard cards are derived from versioned source records; record analysis coverage and exclude unanalysed games from denominators.
- Local time zone and UTC timestamps retained; offline session completion is not dependent on clock synchronization or backend connectivity.
