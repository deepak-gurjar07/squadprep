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

const DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([A-Za-z0-9+/=\s]+)$/i;
const MAX_INLINE_IMAGE_BYTES = 2 * 1024 * 1024; // 2 MB per embedded diagram

function validateImageField(value, fieldName, prefix) {
  if (typeof value !== 'string' || value.trim().length === 0) return;
  const trimmed = value.trim();
  if (trimmed.startsWith('data:')) {
    const match = trimmed.match(DATA_IMAGE_RE);
    if (!match) {
      fail(`${prefix}: invalid data URI in '${fieldName}' (only png/jpg/webp/gif/svg images are allowed)`);
      return;
    }
    const approxBytes = Math.floor((match[2].replace(/\s+/g, '').length * 3) / 4);
    if (approxBytes > MAX_INLINE_IMAGE_BYTES) {
      fail(`${prefix}: '${fieldName}' image exceeds 2 MB limit (${Math.round(approxBytes / 1024)} KB)`);
    }
  }
}

const BARE_MATH_OPTION_RE = /^\${1,2}$/;

function hasBareEmptyDisplayMath(text) {
  if (typeof text !== 'string' || !text.includes('$$')) return false;
  // Ignore escaped dollar signs (\$).
  const sanitized = text.replace(/\\\$/g, '__ESC_DOLLAR__');
  const tokens = sanitized.split('$$');
  // An odd number of unescaped `$$` delimiters indicates a dangling/stripped placeholder.
  if (tokens.length % 2 === 0) {
    return true;
  }
  // Check every paired `$$...$$` interior (odd indices) for empty/whitespace-only blocks
  // or accidental pairing across stripped prose placeholders (e.g. "interval $$ and interval $$").
  for (let i = 1; i < tokens.length; i += 2) {
    const inner = tokens[i].trim();
    if (inner.length === 0) {
      return true;
    }
    if (!/\\/.test(inner) && /^[.,;:?!)]/.test(inner)) {
      return true;
    }
  }
  return false;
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

  const hasStemImage = Boolean(
    (typeof q.image_url === 'string' && q.image_url.trim().length > 0) ||
      (Array.isArray(q.question_image_urls) &&
        q.question_image_urls.some((u) => typeof u === 'string' && u.trim().length > 0)),
  );
  if ((typeof q.question !== 'string' || q.question.trim().length < 2) && !hasStemImage) {
    fail(`${prefix}: missing or too-short 'question' stem (and no diagram image provided)`);
  }
  if (hasBareEmptyDisplayMath(q.question)) {
    fail(`${prefix}: 'question' contains a dangling or empty '$$' math placeholder`);
  }
  if (hasBareEmptyDisplayMath(q.explanation)) {
    fail(`${prefix}: 'explanation' contains a dangling or empty '$$' math placeholder`);
  }

  validateImageField(q.image_url, 'image_url', prefix);
  validateImageField(q.passage_image_url, 'passage_image_url', prefix);
  validateImageField(q.explanation_image_url, 'explanation_image_url', prefix);
  if (Array.isArray(q.question_image_urls)) {
    q.question_image_urls.forEach((u, i) => validateImageField(u, `question_image_urls[${i}]`, prefix));
  }
  if (Array.isArray(q.option_image_urls)) {
    q.option_image_urls.forEach((u, i) => validateImageField(u, `option_image_urls[${i}]`, prefix));
  }

  if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 6) {
    fail(`${prefix}: 'options' must be an array of 2–6 items`);
  } else {
    q.options.forEach((opt, optIdx) => {
      const trimmedOpt = typeof opt === 'string' ? opt.trim() : '';
      const hasText = trimmedOpt.length > 0;
      const optImg = Array.isArray(q.option_image_urls) ? q.option_image_urls[optIdx] : null;
      const hasOptImg = typeof optImg === 'string' && optImg.trim().length > 0;
      if (!hasText && !hasOptImg && !hasStemImage) {
        fail(`${prefix}: option[${optIdx}] is empty (needs text or option_image_urls[${optIdx}])`);
      } else if (BARE_MATH_OPTION_RE.test(trimmedOpt)) {
        fail(`${prefix}: option[${optIdx}] contains a bare empty math placeholder '${trimmedOpt}'`);
      }
    });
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
    if (q?.exam && q.exam !== entry.exam) {
      fail(`${label} -> questions[${idx}]: question exam '${q.exam}' does not match pack exam '${entry.exam}'`);
    }
    if (q?.id) {
      if (seenIds.has(q.id)) {
        fail(`${label}: duplicate question id '${q.id}'`);
      }
      seenIds.add(q.id);
    }
  });

  return parsed.questions.length;
}

function validatePendingPaperFile(filePath, filename) {
  const label = `pending-pr:${filename}`;
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    fail(`${label}: invalid JSON (${err.message})`);
    return 0;
  }

  const questions = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.questions)
      ? parsed.questions
      : null;

  if (!questions || questions.length === 0) {
    fail(`${label}: must contain a non-empty 'questions' array`);
    return 0;
  }

  const seenIds = new Set();
  questions.forEach((q, idx) => {
    validateQuestion(q, idx, label);
    if (q?.id) {
      if (seenIds.has(q.id)) {
        fail(`${label}: duplicate question id '${q.id}'`);
      }
      seenIds.add(q.id);
    }
  });

  return questions.length;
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

const manifestPaperPaths = new Set();
let paperQuestions = 0;
for (const p of papers) {
  const resolved = resolvePackPath(p.file);
  if (resolved) manifestPaperPaths.add(resolved);
  paperQuestions += validatePackEntry(p, 'paper');
}

let subjectQuestions = 0;
for (const s of subjects) {
  subjectQuestions += validatePackEntry(s, 'subject');
}

// Validate any newly uploaded PR paper packs not yet indexed in manifest.json
const papersDir = path.join(path.dirname(manifestPath), 'papers');
let pendingPackCount = 0;
let pendingQuestionCount = 0;
if (fs.existsSync(papersDir)) {
  const filesOnDisk = fs.readdirSync(papersDir).filter((f) => f.endsWith('.json')).sort();
  for (const filename of filesOnDisk) {
    const fullPath = path.join(papersDir, filename);
    if (!manifestPaperPaths.has(fullPath)) {
      pendingPackCount += 1;
      pendingQuestionCount += validatePendingPaperFile(fullPath, filename);
    }
  }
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
if (pendingPackCount > 0) {
  console.log(
    `📦 Validated ${pendingPackCount} newly uploaded PR paper pack(s) (${pendingQuestionCount} Qs) — ready to auto-rebuild & publish on merge.`,
  );
}
