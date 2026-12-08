import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import type { ExamType, GatPart, QuizConfig, Subject } from '@/types/exam';
import { isGatSubject } from '@/lib/nda-utils';
import type { StoredSession } from '@/lib/quiz-session';
import { getIsResumable } from '@/lib/practice/sessionResume';
import { formatPyqPaperLabel, countShiftsInSitting, type PyqPaperGroup } from '@/lib/practice/pyqPaperLabel';
import TimerToggle from '@/components/practice/chrome/TimerToggle';
import OfflineDownloadButton from '@/components/OfflineDownloadButton';
import { ensureQuestionsForExamSubject, fetchManifest } from '@/lib/offline/githubSync';
import { db } from '@/lib/offline/db';

type PyqYearWiseSectionProps = {
  selectedExam: ExamType;
  subject: Subject | '';
  part: GatPart | '';
  isTimed: boolean;
  setIsTimed: (next: boolean) => void;
  activeSessions: Record<string, StoredSession>;
  openTestInterface: (config: QuizConfig, forceAction?: 'resume' | 'fresh') => void;
};

export default function PyqYearWiseSection({
  selectedExam,
  subject,
  part,
  isTimed,
  setIsTimed,
  activeSessions,
  openTestInterface,
}: PyqYearWiseSectionProps) {
  const [pyqPaperGroups, setPyqPaperGroups] = useState<PyqPaperGroup[]>([]);
  const [pyqLoading, setPyqLoading] = useState(false);
  const [restartTarget, setRestartTarget] = useState<{ paper: PyqPaperGroup; label: string } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchPyqOptions() {
      setPyqLoading(true);
      try {
        const grouped = new Map<string, PyqPaperGroup>();

        if (part && isGatSubject(subject)) {
          // NDA GAT Part A / Part B requires question-level part filtering from Dexie
          const questions = await ensureQuestionsForExamSubject(selectedExam, subject);
          questions.forEach((q) => {
            if (q.pool !== 'pyq') return;
            if (q.part !== part) return;
            if (!q.pyqYear || !q.pyqPaper) return;
            const session = q.pyqSession ?? null;
            const key = `${q.pyqYear}|${session === null ? 'null' : session}|${q.pyqPaper}`;
            const existing = grouped.get(key);
            if (!existing) {
              grouped.set(key, {
                year: q.pyqYear,
                session,
                paper: q.pyqPaper,
                subjects: q.subject ? [q.subject] : [],
                totalQuestions: 1,
              });
            } else {
              existing.totalQuestions += 1;
              if (q.subject && !existing.subjects.includes(q.subject)) {
                existing.subjects.push(q.subject);
              }
            }
          });
        } else {
          // Fast path: read paper metadata directly from the manifest index
          const manifest = await fetchManifest(false);
          manifest.papers.forEach((p) => {
            if (p.exam !== selectedExam) return;
            if ((p.pool ?? 'pyq') !== 'pyq') return;
            if (!p.year || !p.paper) return;

            if (subject && subject !== 'Full') {
              const matchingSubj = p.subjects.find(
                (s) => s.toLowerCase() === subject.toLowerCase(),
              );
              if (!matchingSubj) return;
              const countForSubj =
                p.subjectCounts?.[matchingSubj] ??
                p.subjectCounts?.[subject] ??
                (p.subjects.length === 1 ? p.count : 0);
              if (countForSubj <= 0) return;

              const session = p.session ?? null;
              const key = `${p.year}|${session === null ? 'null' : session}|${p.paper}`;
              grouped.set(key, {
                year: p.year,
                session,
                paper: p.paper,
                title: p.title ?? null,
                subjects: [matchingSubj],
                totalQuestions: countForSubj,
              });
              return;
            }

            const session = p.session ?? null;
            const key = `${p.year}|${session === null ? 'null' : session}|${p.paper}`;
            grouped.set(key, {
              year: p.year,
              session,
              paper: p.paper,
              title: p.title ?? null,
              subjects: [...p.subjects],
              totalQuestions: p.count,
            });
          });

          // Merge in any locally cached PYQ papers not present in the manifest
          const localRows = await db.questions.where('[exam+pool]').equals([selectedExam, 'pyq']).toArray();
          const localExtra = new Map<string, PyqPaperGroup>();
          localRows.forEach((q) => {
            if (!q.pyqYear || !q.pyqPaper) return;
            if (subject && subject !== 'Full' && q.subject.toLowerCase() !== subject.toLowerCase()) return;
            const session = q.pyqSession ?? null;
            const key = `${q.pyqYear}|${session === null ? 'null' : session}|${q.pyqPaper}`;
            if (grouped.has(key)) return;
            const existing = localExtra.get(key);
            if (!existing) {
              localExtra.set(key, {
                year: q.pyqYear,
                session,
                paper: q.pyqPaper,
                subjects: q.subject ? [q.subject] : [],
                totalQuestions: 1,
              });
            } else {
              existing.totalQuestions += 1;
              if (q.subject && !existing.subjects.includes(q.subject)) {
                existing.subjects.push(q.subject);
              }
            }
          });
          localExtra.forEach((val, key) => grouped.set(key, val));
        }

        if (cancelled) return;

        const combos = Array.from(grouped.values());
        combos.sort((a, b) => {
          if (b.year !== a.year) return b.year - a.year;
          const aSession = a.session ?? -1;
          const bSession = b.session ?? -1;
          if (bSession !== aSession) return bSession - aSession;
          return b.paper - a.paper;
        });

        setPyqPaperGroups(
          combos.map((group) => ({
            ...group,
            subjects: Array.from(new Set(group.subjects)).sort(),
          })),
        );
      } catch (err) {
        console.error('Failed to load PYQ papers from local manifest/Dexie:', err);
        if (!cancelled) setPyqPaperGroups([]);
      } finally {
        if (!cancelled) setPyqLoading(false);
      }
    }

    fetchPyqOptions();
    return () => {
      cancelled = true;
    };
  }, [selectedExam, subject, part]);

  const attemptPaper = (paper: PyqPaperGroup, forceAction?: 'resume' | 'fresh') => {
    openTestInterface(
      {
        mode: 'pyq',
        exam: selectedExam,
        subject: !subject || subject === 'Full' ? undefined : subject,
        part: part && isGatSubject(subject) ? part : undefined,
        pyqYear: paper.year,
        pyqSession: paper.session,
        pyqPaper: paper.paper,
        pyqTitle: paper.title ?? undefined,
        isTimed,
        count: paper.totalQuestions,
        pyqVariant: 'full',
      },
      forceAction,
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="border border-border/50 bg-card rounded-lg p-6">
        <h3 className="text-lg font-semibold text-heading mb-2">Previous Year Questions</h3>

        <div className="space-y-6">
          {!subject ? (
            <div className="bg-muted/30 rounded-md p-4 text-center">
              <span className="text-sm font-medium text-muted-foreground">Pick a subject.</span>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Practice mode chosen first, above the paper listing, so it
                  applies to every PYQ paper started below. */}
              <div className="mb-2">
                <label className="block text-sm font-medium text-foreground mb-3">Practice Mode</label>
                <div className="flex flex-col sm:flex-row gap-2 text-sm">
                  <TimerToggle value={isTimed} onChange={setIsTimed} />
                </div>
              </div>

              {pyqPaperGroups.length > 0 ? (
                pyqPaperGroups.map((paper) => {
                  const label = formatPyqPaperLabel(
                    selectedExam,
                    paper,
                    countShiftsInSitting(pyqPaperGroups, paper),
                  );
                  return (
                    <div
                      key={`${paper.year}-${paper.session ?? 'null'}-${paper.paper}`}
                      className="border border-border/50 rounded-lg bg-card p-4 space-y-4"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <h4 className="text-base font-semibold text-heading">{label}</h4>
                          <p className="text-xs text-muted-foreground mt-1">
                            {paper.totalQuestions} questions available in this paper.
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <OfflineDownloadButton
                            config={{
                              mode: 'pyq',
                              exam: selectedExam,
                              subject: !subject || subject === 'Full' ? undefined : subject,
                              part: part && isGatSubject(subject) ? part : undefined,
                              pyqYear: paper.year,
                              pyqSession: paper.session,
                              pyqPaper: paper.paper,
                              isTimed,
                              count: paper.totalQuestions,
                              pyqVariant: 'full',
                            }}
                            title={label}
                          />

                          {(() => {
                            const isResumable = getIsResumable(
                              {
                                mode: 'pyq',
                                exam: selectedExam,
                                subject: !subject || subject === 'Full' ? undefined : subject,
                                part: part && isGatSubject(subject) ? part : undefined,
                                pyqYear: paper.year,
                                pyqSession: paper.session,
                                pyqPaper: paper.paper,
                                pyqVariant: 'full',
                                isTimed,
                                count: paper.totalQuestions,
                              },
                              activeSessions,
                            );

                            if (isResumable) {
                              return (
                                <div className="flex gap-2">
                                  <Button
                                    onClick={() => attemptPaper(paper, 'resume')}
                                    variant="default"
                                    size="sm"
                                    className="shrink-0 font-medium"
                                  >
                                    Resume
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="shrink-0 border-destructive/30 hover:bg-destructive/5 text-destructive"
                                    onClick={() => setRestartTarget({ paper, label })}
                                  >
                                    Restart
                                  </Button>
                                </div>
                              );
                            }

                            return (
                              <Button
                                onClick={() => attemptPaper(paper)}
                                variant="secondary"
                                size="sm"
                                className="shrink-0"
                                disabled={pyqLoading || paper.totalQuestions === 0}
                              >
                                Attempt
                              </Button>
                            );
                          })()}
                        </div>
                      </div>

                      {!(subject && subject !== 'Full' && paper.subjects.length <= 1) && (
                        <div className="flex flex-wrap gap-2">
                          {paper.subjects.length > 0 ? (
                            paper.subjects.map((subj) => (
                              <span
                                key={subj}
                                className="px-3 py-1 rounded-full text-xs font-medium bg-muted text-muted-foreground border border-border"
                              >
                                {subj}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-muted-foreground">No subject metadata available.</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : pyqLoading ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground animate-pulse">
                  <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                  Loading PYQ papers...
                </div>
              ) : (
                <div className="bg-muted/30 rounded-md p-4 text-center">
                  <span className="text-sm font-medium text-muted-foreground">
                    No PYQ paper found for this exam yet
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <AlertDialog
        open={Boolean(restartTarget)}
        onOpenChange={(open) => {
          if (!open) setRestartTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restart paper?</AlertDialogTitle>
            <AlertDialogDescription>
              This will clear your saved progress for{' '}
              <span className="font-medium text-foreground">{restartTarget?.label}</span> and start over from Question 1.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (restartTarget) {
                  const target = restartTarget.paper;
                  setRestartTarget(null);
                  attemptPaper(target, 'fresh');
                }
              }}
            >
              Restart
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
