import nodemailer from 'nodemailer';

type ContactKind =
  | 'support'
  | 'feedback'
  | 'contact'
  | 'question-report'
  | 'question-contribution';

interface ApiRequest {
  method?: string;
  body?: unknown;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}

interface ApiResponse {
  status: (code: number) => ApiResponse;
  setHeader: (name: string, value: string) => void;
  json: (payload: Record<string, unknown>) => void;
}

const VALID_KINDS = new Set<ContactKind>([
  'support',
  'feedback',
  'contact',
  'question-report',
  'question-contribution',
]);

const VALID_CONTRIB_EXAMS = new Set(['CDS', 'NDA', 'AFCAT', 'CAPF']);
const MAX_CONTRIB_JSON_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB (safe under Vercel 4.5 MB body limit)
const MAX_CONTRIB_QUESTIONS = 150;

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"\r\n]+@[^\s@<>()[\]\\,;:"\r\n]+\.[^\s@<>()[\]\\,;:"\r\n]+$/;

// Lightweight per-instance rate limiter (10 submissions per 15 min per IP)
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = 10;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (ipHits.get(ip) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 1000) {
    for (const [key, timestamps] of ipHits.entries()) {
      if (timestamps.every((ts) => now - ts >= RATE_LIMIT_WINDOW_MS)) {
        ipHits.delete(key);
      }
    }
  }
  return false;
}

function getClientIp(req: ApiRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    return forwarded[0].split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function asString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

// Strip CR/LF and control characters so user input can never inject SMTP headers.
function sanitizeHeader(value: string, maxLen = 140): string {
  return value.replace(/[\r\n\t\x00-\x1f\x7f]+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeJsonFilename(value: string): string {
  const cleaned = value
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^\.+/, '')
    .replace(/-+/g, '-')
    .slice(0, 75);
  const base = cleaned.replace(/\.json$/i, '') || 'contribution';
  return `${base}.json`;
}

function parseBody(raw: unknown): Record<string, unknown> | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  return null;
}

function extractValidReplyTo(candidate: string): string | undefined {
  const cleaned = sanitizeHeader(candidate, 254);
  return EMAIL_RE.test(cleaned) ? cleaned : undefined;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed.' });
  }

  const body = parseBody(req.body);
  if (!body) {
    return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
  }

  // Honeypot trap: silently accept bot submissions without sending mail
  const website = asString(body.website, 200);
  if (website.length > 0) {
    return res.status(200).json({ ok: true });
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    return res
      .status(429)
      .json({ ok: false, error: 'Too many requests. Please wait a few minutes and try again.' });
  }

  const rawKind = asString(body.kind, 40) as ContactKind;
  if (!VALID_KINDS.has(rawKind)) {
    return res.status(400).json({ ok: false, error: 'Invalid submission kind.' });
  }

  const gmailUser = process.env.GMAIL_USER?.trim();
  const gmailPass = process.env.GMAIL_APP_PASSWORD?.trim();
  const recipient = process.env.CONTACT_TO_EMAIL?.trim() || gmailUser;

  if (!gmailUser || !gmailPass || !recipient) {
    return res
      .status(503)
      .json({ ok: false, error: 'Email service is not configured right now.' });
  }

  let mailSubject = '';
  let mailText = '';
  let replyTo: string | undefined;
  let attachments: Array<{ filename: string; content: string; contentType: string }> | undefined;

  if (rawKind === 'support') {
    const name = asString(body.name, 100);
    const contact = asString(body.contact, 254);
    const message = asString(body.message, 2000);

    if (!message) {
      return res.status(400).json({ ok: false, error: 'Message is required.' });
    }

    replyTo = extractValidReplyTo(contact);
    mailSubject = sanitizeHeader(
      `[SquadPrep Support] Note from ${name || 'Supporter'}`,
    );
    mailText = [
      'New Support Thank-You Note on SquadPrep',
      '---------------------------------------',
      `Name:    ${name || 'Not provided'}`,
      `Contact: ${contact || 'Not provided'}`,
      '',
      'Message:',
      message,
    ].join('\n');
  } else if (rawKind === 'feedback') {
    const name = asString(body.name, 100);
    const email = asString(body.email, 254);
    const feedbackType = asString(body.feedbackType, 60) || 'General';
    const message = asString(body.message, 3000);

    if (!message) {
      return res.status(400).json({ ok: false, error: 'Message is required.' });
    }

    replyTo = extractValidReplyTo(email);
    mailSubject = sanitizeHeader(
      `[SquadPrep Feedback] ${feedbackType} from ${name || 'Anonymous'}`,
    );
    mailText = [
      'New Feedback Submission on SquadPrep',
      '------------------------------------',
      `Type:  ${feedbackType}`,
      `Name:  ${name || 'Anonymous'}`,
      `Email: ${email || 'Not provided'}`,
      '',
      'Message:',
      message,
    ].join('\n');
  } else if (rawKind === 'contact') {
    const name = asString(body.name, 100);
    const email = asString(body.email, 254);
    const contact = asString(body.contact, 254);
    const subjectLine = asString(body.subject, 120);
    const message = asString(body.message, 3000);

    if (!message) {
      return res.status(400).json({ ok: false, error: 'Message is required.' });
    }

    const senderContact = email || contact;
    replyTo = extractValidReplyTo(senderContact);
    mailSubject = sanitizeHeader(
      `[SquadPrep Contact] ${subjectLine || 'Direct Message'} — ${name || 'Visitor'}`,
    );
    mailText = [
      'New Contact Message on SquadPrep',
      '--------------------------------',
      `Name:    ${name || 'Not provided'}`,
      `Contact: ${senderContact || 'Not provided'}`,
      `Subject: ${subjectLine || 'Not provided'}`,
      '',
      'Message:',
      message,
    ].join('\n');
  } else if (rawKind === 'question-contribution') {
    const name = asString(body.name, 100);
    const email = asString(body.email, 254);
    const note = asString(body.note, 2000);
    const title = asString(body.title, 160);
    const submissionType = asString(body.submissionType, 40) || 'Question Pack';
    const rawFilename = asString(body.filename, 120);
    const packJson = typeof body.packJson === 'string' ? body.packJson : '';

    if (!packJson.trim()) {
      return res.status(400).json({ ok: false, error: 'Question pack JSON is required.' });
    }

    const byteLength = Buffer.byteLength(packJson, 'utf8');
    if (byteLength > MAX_CONTRIB_JSON_BYTES) {
      return res.status(413).json({
        ok: false,
        error:
          'This pack with images is over 3.5 MB. Please download the .json file and submit via GitHub PR or split it into 2 smaller batches.',
      });
    }

    let parsedPack: { paperId?: unknown; questions?: unknown };
    try {
      const parsed = JSON.parse(packJson);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return res.status(400).json({ ok: false, error: 'Pack payload must be a JSON object.' });
      }
      parsedPack = parsed as { paperId?: unknown; questions?: unknown };
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid question pack JSON.' });
    }

    if (!Array.isArray(parsedPack.questions) || parsedPack.questions.length === 0) {
      return res.status(400).json({ ok: false, error: 'Pack must contain at least 1 question.' });
    }
    if (parsedPack.questions.length > MAX_CONTRIB_QUESTIONS) {
      return res.status(400).json({
        ok: false,
        error: `Packs are limited to ${MAX_CONTRIB_QUESTIONS} questions per submission.`,
      });
    }

    const subjectCounts: Record<string, number> = {};
    let detectedExam = '';
    let embeddedImages = 0;

    for (let i = 0; i < parsedPack.questions.length; i++) {
      const q = parsedPack.questions[i];
      if (!q || typeof q !== 'object' || Array.isArray(q)) {
        return res.status(400).json({ ok: false, error: `Invalid question entry at index ${i}.` });
      }
      const qObj = q as Record<string, unknown>;
      const qExam = typeof qObj.exam === 'string' ? qObj.exam.trim() : '';
      const qSubj = typeof qObj.subject === 'string' ? qObj.subject.trim() : '';
      if (!VALID_CONTRIB_EXAMS.has(qExam) || !qSubj) {
        return res.status(400).json({ ok: false, error: `Question #${i + 1} has invalid exam or subject.` });
      }
      if (!Array.isArray(qObj.options) || qObj.options.length < 2 || qObj.options.length > 6) {
        return res.status(400).json({ ok: false, error: `Question #${i + 1} must have 2–6 options.` });
      }
      if (
        typeof qObj.correctAnswer !== 'number' ||
        !Number.isInteger(qObj.correctAnswer) ||
        qObj.correctAnswer < 0 ||
        qObj.correctAnswer >= qObj.options.length
      ) {
        return res.status(400).json({ ok: false, error: `Question #${i + 1} has an invalid correctAnswer.` });
      }

      if (!detectedExam) detectedExam = qExam;
      subjectCounts[qSubj] = (subjectCounts[qSubj] || 0) + 1;

      if (typeof qObj.image_url === 'string' && qObj.image_url.startsWith('data:image/')) {
        embeddedImages += 1;
      } else if (Array.isArray(qObj.question_image_urls)) {
        embeddedImages += qObj.question_image_urls.filter(
          (u) => typeof u === 'string' && u.startsWith('data:image/'),
        ).length;
      }
      if (Array.isArray(qObj.option_image_urls)) {
        embeddedImages += qObj.option_image_urls.filter(
          (u) => typeof u === 'string' && u.startsWith('data:image/'),
        ).length;
      }
    }

    const safeFilename = sanitizeJsonFilename(rawFilename || `${detectedExam.toLowerCase()}-contribution.json`);
    const paperId =
      typeof parsedPack.paperId === 'string' && parsedPack.paperId.trim()
        ? parsedPack.paperId.trim().slice(0, 80)
        : 'Custom';
    const qCount = parsedPack.questions.length;
    const sizeKb = Math.max(1, Math.round(byteLength / 1024));
    const subjectSummary = Object.entries(subjectCounts)
      .map(([subj, cnt]) => `  - ${subj}: ${cnt}`)
      .join('\n');

    replyTo = extractValidReplyTo(email);
    mailSubject = sanitizeHeader(
      `[SquadPrep Contribution] ${detectedExam} — ${title || paperId} (${qCount} Q${qCount === 1 ? '' : 's'})`,
    );
    mailText = [
      'New Question Contribution on SquadPrep (No-GitHub Email Submission)',
      '===================================================================',
      `Type:             ${submissionType}`,
      `Title:            ${title || paperId}`,
      `Exam:             ${detectedExam}`,
      `Paper ID:         ${paperId}`,
      `Questions:        ${qCount}`,
      `Embedded Images:  ${embeddedImages}`,
      `Attachment:       ${safeFilename} (${sizeKb} KB)`,
      '',
      `Contributor Name:  ${name || 'Not provided'}`,
      `Contributor Email: ${email || 'Not provided'}`,
      '',
      'Subject Breakdown:',
      subjectSummary,
      ...(note ? ['', 'Note from Contributor:', note] : []),
      '',
      'How to Publish After Verifying:',
      '1. Download the attached .json file.',
      '2. Upload it to: https://github.com/deepak-gurjar07/squadprep/upload/main/public/pyq-static/2026-08-17/papers',
      '3. Commit / Merge to main — GitHub Actions will automatically extract any embedded images, rebuild subject packs, update manifest.json, and deploy!',
    ].join('\n');

    attachments = [
      {
        filename: safeFilename,
        content: packJson,
        contentType: 'application/json',
      },
    ];
  } else {
    // question-report
    const questionCode = asString(body.questionCode, 120);
    const questionId = asString(body.questionId, 120);
    const exam = asString(body.exam, 40) || 'Unknown Exam';
    const subject = asString(body.subject, 80) || 'Unknown Subject';
    const topic = asString(body.topic, 120) || 'Not specified';
    const subtopic = asString(body.subtopic, 120);
    const reason = asString(body.reason, 120);
    const details = asString(body.details, 2000);
    const currentAnswer = asString(body.currentAnswer, 60);
    const questionText = asString(body.questionText, 1500);

    if (!reason) {
      return res.status(400).json({ ok: false, error: 'Please select a reason for the report.' });
    }
    if (!questionCode && !questionId) {
      return res.status(400).json({ ok: false, error: 'Question identifier is required.' });
    }

    const codeLabel = questionCode || questionId;
    mailSubject = sanitizeHeader(
      `[SquadPrep Report] ${exam} - ${subject} (${codeLabel}): ${reason}`,
    );
    mailText = [
      'New Question Issue Report on SquadPrep',
      '--------------------------------------',
      `Question Code:  ${questionCode || 'N/A'}`,
      `Question ID:    ${questionId || 'N/A'}`,
      `Exam:           ${exam}`,
      `Subject:        ${subject}`,
      `Topic:          ${topic}${subtopic ? ` / ${subtopic}` : ''}`,
      `Reason:         ${reason}`,
      ...(currentAnswer ? [`Current Answer: ${currentAnswer}`] : []),
      '',
      'Student Notes / Details:',
      details || '(No additional notes provided)',
      ...(questionText ? ['', 'Question Text:', questionText] : []),
    ].join('\n');
  }

  try {
    const transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: gmailUser,
        pass: gmailPass,
      },
    });

    await transporter.sendMail({
      from: `"SquadPrep" <${gmailUser}>`,
      to: recipient,
      ...(replyTo ? { replyTo } : {}),
      subject: mailSubject,
      text: mailText,
      ...(attachments ? { attachments } : {}),
    });

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[api/contact] Failed to deliver email:', err instanceof Error ? err.message : 'Unknown error');
    return res
      .status(502)
      .json({ ok: false, error: 'Could not deliver message right now. Please try again shortly.' });
  }
}
