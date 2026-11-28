import nodemailer from 'nodemailer';

type ContactKind = 'support' | 'feedback' | 'contact' | 'question-report';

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
]);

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
    });

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[api/contact] Failed to deliver email:', err instanceof Error ? err.message : 'Unknown error');
    return res
      .status(502)
      .json({ ok: false, error: 'Could not deliver message right now. Please try again shortly.' });
  }
}
