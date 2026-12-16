import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { usePersistedState } from '@/hooks/usePersistedState';
import {
  examSlugToType,
  examTypeToSlug,
  getExamSectionLabel,
  isExamSectionSlug,
  sectionSlugToPracticeParams,
  type ExamSectionSlug,
} from '@/lib/exam-routing';
import SEO from '@/components/SEO';
import JsonLd, { buildBreadcrumbJsonLd } from '@/components/JsonLd';
import { useExam } from '@/context/ExamContext';
import type { ExamType, GatPart, QuizConfig, Subject } from '@/types/exam';
import { isGatSubject } from '@/lib/nda-utils';
import { FULL_MOCK_COUNTS } from '@/lib/practice/fullMockCounts';
import { encodeQuizConfig } from '@/lib/quiz-url-state';
import { loadAllSessions, pruneStaleSessions, type StoredSession } from '@/lib/quiz-session';
import SubjectSelector from '@/components/practice/chrome/SubjectSelector';
import GatPartSelector from '@/components/practice/chrome/GatPartSelector';
import FullMocksSection from '@/components/practice/sections/FullMocksSection';
import PyqYearWiseSection from '@/components/practice/sections/PyqYearWiseSection';
import TopicWiseMocksSection from '@/components/practice/sections/TopicWiseMocksSection';
import PyqTopicWiseSection from '@/components/practice/sections/PyqTopicWiseSection';
import { ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fetchManifest } from '@/lib/offline/githubSync';
import { db } from '@/lib/offline/db';

const SUBJECT_DISPLAY_ORDER: Partial<Record<ExamType, string[]>> = {
  CDS: ['English', 'General Knowledge', 'Elementary Mathematics'],
  NDA: ['Mathematics', 'GAT'],
  AFCAT: ['English', 'General Knowledge', 'Mathematics', 'Reasoning'],
  CAPF: ['General Ability & Intelligence'],
};

function isAllowedExamSubject(exam: ExamType, subject: string): boolean {
  const allowed = SUBJECT_DISPLAY_ORDER[exam];
  if (!allowed) return true;
  return allowed.includes(subject);
}

function orderSubjects(exam: ExamType, subjects: string[]): string[] {
  const preferred = SUBJECT_DISPLAY_ORDER[exam];
  if (!preferred) return [...subjects].sort();
  const rank = new Map(preferred.map((name, i) => [name, i]));
  return [...subjects].sort((a, b) => {
    const ra = rank.has(a) ? (rank.get(a) as number) : Number.POSITIVE_INFINITY;
    const rb = rank.has(b) ? (rank.get(b) as number) : Number.POSITIVE_INFINITY;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });
}

const SECTION_COPY: Record<ExamSectionSlug, { title: string; description: string }> = {
  'full-mocks': {
    title: getExamSectionLabel('full-mocks'),
    description: 'Full-length, timed paper.',
  },
  'topic-wise-mocks': {
    title: getExamSectionLabel('topic-wise-mocks'),
    description: 'Targeted practice by topic and count.',
  },
  'pyq-year-wise': {
    title: getExamSectionLabel('pyq-year-wise'),
    description: 'PYQ papers by year and session.',
  },
  'pyq-topic-wise': {
    title: getExamSectionLabel('pyq-topic-wise'),
    description: 'PYQs filtered by topic and subtopic.',
  },
};

export default function ExamSectionPage() {
  const { examSlug, sectionSlug } = useParams();
  const exam = examSlugToType(examSlug);

  if (!exam || !isExamSectionSlug(sectionSlug)) {
    return <Navigate to="/exams" replace />;
  }

  if (exam === 'CAPF') {
    const copy = SECTION_COPY[sectionSlug];
    return (
      <div className="min-h-[calc(100vh-3.5rem)] py-8">
        <SEO
          title={`CAPF ${copy.title} — Coming Soon`}
          description="CAPF (AC) Paper I previous year questions and mock tests are coming soon on SquadPrep."
          noIndex
        />
        <div className="container mx-auto px-4 max-w-3xl">
          <Link
            to="/exams/capf"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground mb-6"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Back to CAPF Hub
          </Link>
          <div className="border border-border rounded-xl bg-card p-6 sm:p-8">
            <div className="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center mb-4">
              <Clock className="w-5 h-5" />
            </div>
            <p className="text-xs font-medium text-muted-foreground mb-1">
              CAPF (AC) · Coming soon
            </p>
            <h1 className="text-2xl font-bold text-heading mb-2">
              {copy.title} are on the way
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed mb-6">
              Verified UPSC CAPF Paper I question packs aren&apos;t live yet, so we&apos;ve paused this section instead of showing an empty screen. You can check historical CAPF cutoffs and eligibility on the CAPF Hub, or practice CDS General Knowledge for UPSC-level GS prep.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button asChild size="sm">
                <Link to="/exams/capf">Open CAPF Guide &amp; Cutoffs</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="/exams/cds">Practice CDS</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to="/contribute">Contribute CAPF Papers</Link>
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <ExamSectionContent exam={exam} sectionSlug={sectionSlug} />;
}

type ExamSectionContentProps = {
  exam: ExamType;
  sectionSlug: ExamSectionSlug;
};

function ExamSectionContent({ exam, sectionSlug }: ExamSectionContentProps) {
  const navigate = useNavigate();
  const { setSelectedExam } = useExam();
  const params = sectionSlugToPracticeParams(sectionSlug);
  const copy = SECTION_COPY[sectionSlug];

  const filterKey = `practice-filters:${exam}:${sectionSlug}`;
  const [availableSubjects, setAvailableSubjects] = useState<string[]>([]);
  const [subjectCounts, setSubjectCounts] = useState<Record<string, number> | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [subject, setSubject] = usePersistedState<Subject | ''>(`${filterKey}:subject`, '');
  const [part, setPart] = usePersistedState<GatPart | ''>(`${filterKey}:part`, '');
  const [isTimed, setIsTimed] = usePersistedState<boolean>(`${filterKey}:isTimed`, true);
  const [activeSessions, setActiveSessions] = useState<Record<string, StoredSession>>({});

  useEffect(() => {
    setSelectedExam(exam);
  }, [exam, setSelectedExam]);

  useEffect(() => {
    pruneStaleSessions();
    setActiveSessions(loadAllSessions());

    const refresh = () => setActiveSessions(loadAllSessions());
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  useEffect(() => {
    if (!isGatSubject(subject) && part !== '') {
      setPart('');
    }
  }, [subject, part, setPart]);

  // Fetch available subjects from manifest + local Dexie cache
  useEffect(() => {
    let cancelled = false;
    async function fetchSubjects() {
      setLoading(true);
      try {
        if (params.mode === 'full') {
          const subjects = orderSubjects(exam, Object.keys(FULL_MOCK_COUNTS[exam] || {}));
          if (exam === 'AFCAT' && !subjects.includes('Full')) {
            subjects.unshift('Full');
          }
          if (!cancelled) setAvailableSubjects(subjects);
          return;
        }

        const manifest = await fetchManifest(false);
        const subjectSet = new Set<string>();

        manifest.subjects.forEach((s) => {
          if (s.exam === exam && isAllowedExamSubject(exam, s.subject)) {
            subjectSet.add(s.subject);
          }
        });
        if (sectionSlug !== 'pyq-topic-wise') {
          manifest.papers.forEach((p) => {
            if (p.exam === exam) {
              p.subjects.forEach((s) => {
                if (isAllowedExamSubject(exam, s)) subjectSet.add(s);
              });
            }
          });
        }

        // Also check locally synced/imported questions in Dexie
        const localRows = await db.questions.where('exam').equals(exam).toArray();
        localRows.forEach((q) => {
          if (q.subject && isAllowedExamSubject(exam, q.subject)) {
            subjectSet.add(q.subject);
          }
        });

        const unique = orderSubjects(exam, Array.from(subjectSet));
        if (exam === 'AFCAT' && sectionSlug === 'pyq-year-wise' && !unique.includes('Full')) {
          unique.unshift('Full');
        }
        if (!cancelled) setAvailableSubjects(unique);
      } catch (err) {
        console.error('Failed to load subjects from local manifest/Dexie:', err);
        const fallback = orderSubjects(exam, Object.keys(FULL_MOCK_COUNTS[exam] || {}));
        if (!cancelled) setAvailableSubjects(fallback);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchSubjects();
    return () => {
      cancelled = true;
    };
  }, [exam, params.mode, sectionSlug]);

  // Per-subject paper/mock counts for chip "(N)" hints
  useEffect(() => {
    if (sectionSlug !== 'pyq-year-wise' && sectionSlug !== 'full-mocks') {
      setSubjectCounts(undefined);
      return;
    }
    let cancelled = false;
    async function fetchCounts() {
      try {
        const manifest = await fetchManifest(false);
        if (cancelled) return;

        if (sectionSlug === 'pyq-year-wise') {
          const seen = new Map<string, Set<string>>();
          const fullTuples = new Set<string>();

          manifest.papers.forEach((p) => {
            if (p.exam !== exam || (p.pool ?? 'pyq') !== 'pyq') return;
            if (!p.year || !p.paper) return;
            const tuple = `${p.year}|${p.session ?? 'null'}|${p.paper}`;
            fullTuples.add(tuple);
            p.subjects.forEach((subj) => {
              if (!isAllowedExamSubject(exam, subj)) return;
              if (!seen.has(subj)) seen.set(subj, new Set());
              seen.get(subj)!.add(tuple);
            });
          });

          const counts: Record<string, number> = {};
          seen.forEach((tuples, subj) => {
            counts[subj] = tuples.size;
          });
          if (exam === 'AFCAT' && fullTuples.size > 0) {
            counts['Full'] = fullTuples.size;
          }
          if (!cancelled) setSubjectCounts(counts);
          return;
        }

        // full-mocks
        const seen = new Map<string, Set<string>>();
        manifest.papers.forEach((p) => {
          if (p.exam !== exam || (p.pool !== 'mock' && !p.mockId)) return;
          const mid = p.mockId || p.id;
          p.subjects.forEach((subj) => {
            if (!seen.has(subj)) seen.set(subj, new Set());
            seen.get(subj)!.add(mid);
          });
        });

        const localMocks = await db.questions.where('[exam+pool]').equals([exam, 'mock']).toArray();
        localMocks.forEach((q) => {
          if (!q.mockId || !q.subject) return;
          if (!seen.has(q.subject)) seen.set(q.subject, new Set());
          seen.get(q.subject)!.add(q.mockId);
        });

        const counts: Record<string, number> = {};
        seen.forEach((mockIds, subj) => {
          counts[subj] = mockIds.size;
        });
        if (!cancelled) setSubjectCounts(counts);
      } catch {
        if (!cancelled) setSubjectCounts(undefined);
      }
    }
    fetchCounts();
    return () => {
      cancelled = true;
    };
  }, [exam, sectionSlug]);

  useEffect(() => {
    if (loading || availableSubjects.length === 0) return;
    if (subject && !availableSubjects.includes(subject)) {
      setSubject('');
    }
  }, [loading, availableSubjects, subject, setSubject]);

  const openTestInterface = (config: QuizConfig, forceAction?: 'resume' | 'fresh') => {
    const encoded = encodeQuizConfig(config);
    let url = `/exams/${examTypeToSlug(exam)}/${sectionSlug}/session?c=${encoded}`;
    if (forceAction) url += `&${forceAction}=true`;
    navigate(url, { state: { config } });
  };

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title={`${exam} ${copy.title}`}
        description={`Practice ${exam} ${copy.title.toLowerCase()} on SquadPrep. ${copy.description}`}
        keywords={`${exam} ${copy.title.toLowerCase()}, ${exam} preparation, ${exam} practice, ${exam} mock test, ${exam} PYQ`}
      />
      <JsonLd
        id={`breadcrumb-${examTypeToSlug(exam)}-${sectionSlug}`}
        data={buildBreadcrumbJsonLd([
          { name: 'Home', path: '/' },
          { name: 'Exams', path: '/exams' },
          { name: exam, path: `/exams/${examTypeToSlug(exam)}` },
          { name: copy.title, path: `/exams/${examTypeToSlug(exam)}/${sectionSlug}` },
        ])}
      />
      <div className="container mx-auto px-3 sm:px-4 max-w-2xl">
        <nav aria-label="Breadcrumb" className="mb-4 flex min-h-8 items-center gap-1 text-sm">
          <Link
            to={`/exams/${examTypeToSlug(exam)}`}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            aria-label={`Back to ${exam} exam hub`}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            {exam}
          </Link>
          <ChevronRight className="hidden h-3.5 w-3.5 text-muted-foreground/60 sm:block" aria-hidden="true" />
          <span className="hidden truncate text-muted-foreground sm:block" aria-current="page">
            {copy.title}
          </span>
        </nav>
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-heading mb-1">{copy.title}</h1>
          <p className="text-muted-foreground text-sm">{copy.description}</p>
        </div>

        <div className="mb-8">
          <label className="block text-sm font-medium text-foreground mb-3">Select Subject</label>
          <SubjectSelector
            availableSubjects={availableSubjects}
            subject={subject}
            onChange={(s) => {
              setSubject(s);
              setPart('');
            }}
            loading={loading}
            subjectCounts={subjectCounts}
          />
        </div>

        {isGatSubject(subject) && <GatPartSelector part={part} onChange={(p) => setPart(p)} />}

        {sectionSlug === 'full-mocks' ? (
          <FullMocksSection
            selectedExam={exam}
            subject={subject}
            part={part}
            isTimed={isTimed}
            setIsTimed={setIsTimed}
            activeSessions={activeSessions}
            openTestInterface={openTestInterface}
          />
        ) : sectionSlug === 'topic-wise-mocks' ? (
          <TopicWiseMocksSection
            selectedExam={exam}
            subject={subject}
            part={part}
            isTimed={isTimed}
            setIsTimed={setIsTimed}
            loading={loading}
            openTestInterface={openTestInterface}
          />
        ) : sectionSlug === 'pyq-year-wise' ? (
          <PyqYearWiseSection
            selectedExam={exam}
            subject={subject}
            part={part}
            isTimed={isTimed}
            setIsTimed={setIsTimed}
            activeSessions={activeSessions}
            openTestInterface={openTestInterface}
          />
        ) : (
          <PyqTopicWiseSection
            selectedExam={exam}
            subject={subject}
            part={part}
            isTimed={isTimed}
            setIsTimed={setIsTimed}
            loading={loading}
            openTestInterface={openTestInterface}
          />
        )}
      </div>
    </div>
  );
}
