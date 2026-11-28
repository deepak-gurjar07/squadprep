#!/usr/bin/env node
/**
 * SquadPrep Question Pack & Manifest Validator (Zero-Cloud CI Check)
 *
 * Validates:
 *   1. manifest.json syntax and required fields
 *   2. Every referenced paper & subject JSON pack exists and is valid JSON
 *   3. Exact SHA-256 digest match between manifest entry and pack file bytes
 *   4. Exact question count match between manifest entry and pack.questions.length
 *   5. Every question satisfies required fields, valid exam/subject enums,
 *      unique IDs within each pack, and 0 <= correctAnswer < options.length
 *
 * Usage:
 *   node scripts/validate-packs.mjs
 *   node scripts/validate-packs.mjs --manifest public/pyq-static/2026-08-17/manifest.json
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const VALID_EXAMS = new Set(['CDS', 'NDA', 'AFCAT', 'CAPF']);
const VALID_SUBJECTS = new Set([
  'English',
  'General Knowledge',
  'Elementary Mathematics',
  'GAT',
  'Mathematics',
  'Reasoning',
  'Full',
  'General Ability & Intelligence',
]);
const VALID_DIFFICULTIES = new Set(['easy', 'medium', 'hard', 'exam-level']);

const args = process.argv.slice(2);
const manifestArgIdx = args.indexOf('--manifest');
const manifestRel =
  manifestArgIdx !== -1 && args[manifestArgIdx + 1]
    ? args[manifestArgIdx + 1]
    : 'public/pyq-static/2026-08-17/manifest.json';

const repoRoot = process.cwd();
const manifestPath = path.resolve(repoRoot, manifestRel);
const publicDir = path.resolve(repoRoot, 'public');

const errors = [];

function fail(msg) {
  errors.push(msg);
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function resolvePackPath(fileField) {
  if (!fileField || typeof fileField !== 'string' || fileField.includes('..')) {
    return null;
  }
  const clean = fileField.replace(/^\/+/, '');
  const candidatePublic = path.resolve(publicDir, clean);
  if (fs.existsSync(candidatePublic)) return candidatePublic;
  const candidateRoot = path.resolve(repoRoot, clean);
  if (fs.existsSync(candidateRoot)) return candidateRoot;
  return candidatePublic;
}

function validateQuestion(q, idx, label) {
  const prefix = `${label} -> questions[${idx}]`;
  if (!q || typeof q !== 'object') {
    fail(`${prefix}: must be an object`);
    return;
  }
  if (typeof q.id !== 'string' || q.id.trim().length === 0) {
    fail(`${prefix}: missing non-empty string 'id'`);
  }
  if (!VALID_EXAMS.has(q.exam)) {
    fail(`${prefix}: invalid exam '${q.exam}'`);
  }
  if (!VALID_SUBJECTS.has(q.subject)) {
    fail(`${prefix}: invalid subject '${q.subject}'`);
  }
  if (typeof q.topic !== 'string' || q.topic.trim().length === 0) {
    fail(`${prefix}: missing non-empty 'topic'`);
  }
  if (q.difficulty != null && !VALID_DIFFICULTIES.has(q.difficulty)) {
    fail(`${prefix}: invalid difficulty '${q.difficulty}'`);
  }
  if (typeof q.question !== 'string' || q.question.trim().length < 2) {
    fail(`${prefix}: missing or too-short 'question' stem`);
  }
  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) {
    fail(`${prefix}: 'options' must be an array of 2–6 items`);
  } else {
    if (
      typeof q.correctAnswer !== 'number' ||
      !Number.isInteger(q.correctAnswer) ||
      q.correctAnswer < 0 ||
      q.correctAnswer >= q.options.length
    ) {
      fail(`${prefix}: correctAnswer (${q.correctAnswer}) out of bounds [0..${q.options.length - 1}]`);
    }
  }
}

function validatePackEntry(entry, kind) {
  const label = `${kind}:${entry.id}`;
  if (!entry.id || !VALID_EXAMS.has(entry.exam)) {
    fail(`${label}: invalid id or exam '${entry.exam}'`);
    return 0;
  }
  if (!/^[a-f0-9]{64}$/i.test(entry.sha256 || '')) {
    fail(`${label}: invalid sha256 '${entry.sha256}'`);
  }

  const filePath = resolvePackPath(entry.file);
  if (!filePath || !fs.existsSync(filePath)) {
    fail(`${label}: pack file not found (${entry.file})`);
    return 0;
  }

  const rawBuf = fs.readFileSync(filePath);
  const actualHash = sha256Buffer(rawBuf);
  if (entry.sha256 && actualHash.toLowerCase() !== entry.sha256.toLowerCase()) {
    fail(`${label}: SHA-256 mismatch (manifest=${entry.sha256}, actual=${actualHash})`);
  }

  let parsed;
  try {
    parsed = JSON.parse(rawBuf.toString('utf8'));
  } catch (err) {
    fail(`${label}: invalid JSON (${err.message})`);
    return 0;
  }

  if (!parsed || !Array.isArray(parsed.questions)) {
    fail(`${label}: missing 'questions' array`);
    return 0;
  }

  if (typeof entry.count === 'number' && parsed.questions.length !== entry.count) {
    fail(`${label}: count mismatch (manifest=${entry.count}, actual=${parsed.questions.length})`);
  }

  const seenIds = new Set();
  parsed.questions.forEach((q, idx) => {
    validateQuestion(q, idx, label);
    if (q?.id) {
      if (seenIds.has(q.id)) {
        fail(`${label}: duplicate question id '${q.id}'`);
      }
      seenIds.add(q.id);
    }
  });

  return parsed.questions.length;
}

if (!fs.existsSync(manifestPath)) {
  console.error(`Manifest not found at ${manifestPath}`);
  process.exit(1);
}

let manifest;
try {
  manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
} catch (err) {
  console.error(`Failed to parse manifest JSON: ${err.message}`);
  process.exit(1);
}

if (!manifest.schemaVersion || !manifest.snapshotVersion) {
  fail('manifest: missing schemaVersion or snapshotVersion');
}

const papers = Array.isArray(manifest.papers) ? manifest.papers : [];
const subjects = Array.isArray(manifest.subjects) ? manifest.subjects : [];

let paperQuestions = 0;
for (const p of papers) {
  paperQuestions += validatePackEntry(p, 'paper');
}

let subjectQuestions = 0;
for (const s of subjects) {
  subjectQuestions += validatePackEntry(s, 'subject');
}

if (errors.length > 0) {
  console.error(`\n❌ Validation failed with ${errors.length} error(s):\n`);
  errors.slice(0, 50).forEach((e) => console.error(`  - ${e}`));
  if (errors.length > 50) {
    console.error(`  ...and ${errors.length - 50} more errors.`);
  }
  process.exit(1);
}

console.log(
  `✅ Validated manifest (${manifest.snapshotVersion}): ${papers.length} paper packs (${paperQuestions} Qs) + ${subjects.length} subject packs (${subjectQuestions} Qs) — all SHA-256 digests and schemas valid.`,
);
