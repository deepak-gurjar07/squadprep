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
import { FULL_MOCK_COUNTS } from '@/lib/practice/fullMockCounts';
import TimerToggle from '@/components/practice/chrome/TimerToggle';
import OfflineDownloadButton from '@/components/OfflineDownloadButton';
import { RANDOM_FULL_MOCK_TEMPORARILY_DISABLED } from '@/config/availability';
import { fetchManifest } from '@/lib/offline/githubSync';
import { db } from '@/lib/offline/db';

type FullMocksSectionProps = {
  selectedExam: ExamType;
  subject: Subject | '';
  part: GatPart | '';
  isTimed: boolean;
  setIsTimed: (next: boolean) => void;
  activeSessions: Record<string, StoredSession>;
  openTestInterface: (config: QuizConfig, forceAction?: 'resume' | 'fresh') => void;
};

export default function FullMocksSection({
  selectedExam,
  subject,
  part,
  isTimed,
  setIsTimed,
  activeSessions,
  openTestInterface,
}: FullMocksSectionProps) {
  const [dbMocks, setDbMocks] = useState<{ mockId: string; count: number }[]>([]);
  const [dbMocksLoading, setDbMocksLoading] = useState(false);
  const [restartTarget, setRestartTarget] = useState<
    { kind: 'standard'; mockId: string } | { kind: 'dynamic' } | null
  >(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchDbMocks() {
      if (!subject) {
        setDbMocks([]);
        return;
      }

      setDbMocksLoading(true);
      try {
        const counts: Record<string, number> = {};

        // 1. Check manifest for any mock-pool papers
        const manifest = await fetchManifest(false);
        manifest.papers.forEach((p) => {
          if (p.exam !== selectedExam) return;
          if (p.pool !== 'mock' && !p.mockId) return;
          const mockId = p.mockId || p.id;
          if (subject !== 'Full') {
            const match = p.subjects.find((s) => s.toLowerCase() === subject.toLowerCase());
            if (!match) return;
            const c = p.subjectCounts?.[match] ?? p.count;
            counts[mockId] = (counts[mockId] || 0) + c;
          } else {
            counts[mockId] = (counts[mockId] || 0) + p.count;
          }
        });

        // 2. Also include any locally cached mock questions in Dexie
        const localMocks = await db.questions.where('[exam+pool]').equals([selectedExam, 'mock']).toArray();
        const localCounts: Record<string, number> = {};
        localMocks.forEach((q) => {
          if (!q.mockId) return;
          if (subject !== 'Full' && q.subject.toLowerCase() !== subject.toLowerCase()) return;
          if (part && isGatSubject(subject) && q.part !== part) return;
          localCounts[q.mockId] = (localCounts[q.mockId] || 0) + 1;
        });

        Object.entries(localCounts).forEach(([mockId, cnt]) => {
          if (!counts[mockId] || (part && isGatSubject(subject))) {
            counts[mockId] = cnt;
          }
        });

        if (cancelled) return;
        const mocksArray = Object.entries(counts)
          .filter(([, c]) => c > 0)
          .map(([mockId, count]) => ({ mockId, count }))
          .sort((a, b) => a.mockId.localeCompare(b.mockId));
        setDbMocks(mocksArray);
      } catch (err) {
        console.error('Failed to load local mock tests:', err);
        if (!cancelled) setDbMocks([]);
      } finally {
        if (!cancelled) setDbMocksLoading(false);
      }
    }

    fetchDbMocks();
    return () => {
      cancelled = true;
    };
  }, [selectedExam, subject, part]);

  const startFullLength = (mockId: string, forceAction?: 'resume' | 'fresh') => {
    if (!subject) return;
    const dbMock = dbMocks.find((m) => m.mockId === mockId);
    if (!dbMock) return;

    const partForConfig = part && isGatSubject(subject) ? part : undefined;
    openTestInterface(
      {
        mode: 'full-length',
        exam: selectedExam,
        subject,
        part: partForConfig,
        mockId,
        count: dbMock.count,
        isTimed,
      },
      forceAction,
    );
  };

  const startDynamicFullLength = (forceAction?: 'resume' | 'fresh') => {
    if (!subject) return;
    const partForConfig = part && isGatSubject(subject) ? part : undefined;
    openTestInterface(
      {
        mode: 'full-length-dynamic',
        exam: selectedExam,
        subject,
        part: partForConfig,
        count: FULL_MOCK_COUNTS[selectedExam]?.[subject] || 100,
        isTimed,
      },
      forceAction,
    );
  };

  return (
    <div className="space-y-6">
      <div className="border border-border/50 bg-card rounded-lg p-6">
        <h3 className="text-lg font-semibold mb-4">Simulated Exam Environment</h3>

        {!subject ? (
          <div className="bg-muted/30 rounded-md p-4 text-center">
            <span className="text-sm font-medium text-muted-foreground">Pick a subject.</span>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Practice mode chosen first, above the paper listing, so it applies
                to every mock started below. */}
            <div className="space-y-2">
              <label className="block text-sm font-medium text-foreground mb-3">Practice Mode</label>
              <div className="flex flex-col sm:flex-row gap-2 text-sm">
                <TimerToggle value={isTimed} onChange={setIsTimed} />
              </div>
            </div>

            {dbMocksLoading && dbMocks.length === 0 && (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground animate-pulse">
                <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                Loading mock tests...
              </div>
            )}
            {dbMocks.length > 0 && (
              <div className="space-y-3">
                <label className="block text-sm font-medium text-foreground mb-2 border-b border-border pb-2">
                  Standard Mock Tests
                </label>
                {dbMocks.map((m) => {
                  const isResumable = getIsResumable(
                    {
                      mode: 'full-length',
                      exam: selectedExam,
                      subject,
                      part: part && isGatSubject(subject) ? part : undefined,
                      mockId: m.mockId,
                      count: m.count,
                      isTimed,
                    },
                    activeSessions,
                  );

                  return (
                    <div key={m.mockId} className="border border-border/50 rounded-lg bg-card p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <h4 className="text-base font-semibold text-foreground">{m.mockId}</h4>
                          <p className="text-xs text-muted-foreground mt-1">{m.count} Questions available.</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <OfflineDownloadButton
                            config={{
                              mode: 'full-length',
                              exam: selectedExam,
                              subject: subject || undefined,
                              part: part && isGatSubject(subject) ? part : undefined,
                              mockId: m.mockId,
                              count: m.count,
                              isTimed,
                            }}
                            title={`${selectedExam} Mock - ${m.mockId}`}
                          />

                          {isResumable ? (
                            <div className="flex gap-2">
                              <Button
                                variant="default"
                                size="sm"
                                onClick={() => startFullLength(m.mockId, 'resume')}
                              >
                                Resume
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-destructive/30 hover:bg-destructive/5 text-destructive"
                                onClick={() => setRestartTarget({ kind: 'standard', mockId: m.mockId })}
                              >
                                Restart
                              </Button>
                            </div>
                          ) : (
                            <Button
                              onClick={() => startFullLength(m.mockId)}
                              variant="secondary"
                              size="sm"
                              disabled={dbMocksLoading || m.count === 0}
                            >
                              Attempt
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="space-y-2 pt-4 border-t border-border/50">
              <label className="block text-sm font-medium text-foreground">Unlimited Practice</label>
              {RANDOM_FULL_MOCK_TEMPORARILY_DISABLED ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
                  <h4 className="text-sm font-semibold">Random Mock Test temporarily paused</h4>
                  <p className="mt-1 text-xs leading-5">
                    Random generation is paused. You can continue using the fixed mock tests listed above.
                  </p>
                </div>
              ) : (
                (() => {
                  const isResumable = getIsResumable(
                    {
                      mode: 'full-length-dynamic',
                      exam: selectedExam,
                      subject,
                      part: part && isGatSubject(subject) ? part : undefined,
                      count: FULL_MOCK_COUNTS[selectedExam]?.[subject] || 100,
                      isTimed,
                    },
                    activeSessions,
                  );

                  return (
                    <div className="border border-border/50 rounded-lg bg-card p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <h4 className="text-base font-semibold text-foreground">Random Mock Test</h4>
                          <p className="text-xs text-muted-foreground mt-1">
                            {FULL_MOCK_COUNTS[selectedExam]?.[subject] || 100} Questions pool drawn locally from your offline bank.
                          </p>
                        </div>
                        <div className="flex gap-2 shrink-0">
                          {isResumable ? (
                            <>
                              <Button
                                variant="default"
                                size="sm"
                                onClick={() => startDynamicFullLength('resume')}
                              >
                                Resume
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="border-destructive/30 hover:bg-destructive/5 text-destructive"
                                onClick={() => setRestartTarget({ kind: 'dynamic' })}
                              >
                                Restart
                              </Button>
                            </>
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => startDynamicFullLength()}
                            >
                              Attempt
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        )}
      </div>

      <AlertDialog
        open={Boolean(restartTarget)}
        onOpenChange={(open) => {
          if (!open) setRestartTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restart mock test?</AlertDialogTitle>
            <AlertDialogDescription>
              {restartTarget?.kind === 'standard'
                ? `This will clear your current progress for ${restartTarget.mockId} and start over from Question 1.`
                : 'This will clear your current random mock progress and start over from Question 1.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                const target = restartTarget;
                setRestartTarget(null);
                if (!target) return;
                if (target.kind === 'standard') {
                  startFullLength(target.mockId, 'fresh');
                } else {
                  startDynamicFullLength('fresh');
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
