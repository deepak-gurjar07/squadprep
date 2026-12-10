import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/context/AuthContext';
import { fetchProfileStats, type ProfileStats } from '@/lib/quiz-utils';
import {
  RotateCcw,
  ShieldAlert,
  Trash2,
  CalendarClock,
} from 'lucide-react';
import { toast } from 'sonner';
import SEO from '@/components/SEO';
import DataBackupPanel from '@/components/DataBackupPanel';
import ByokSettingsCard from '@/components/ai/ByokSettingsCard';
import { db, getMeta, setMeta } from '@/lib/offline/db';
import type { ExamType } from '@/types/exam';

interface AcademyDetails {
  academy: string;
  commission: string;
  path: string;
}

interface LocalGoalPrefs {
  target_service?: string;
  target_academy?: string;
  commission_type?: string;
}

const PROFILE_TABS = ['backup', 'profile', 'ai'] as const;
type ProfileTab = (typeof PROFILE_TABS)[number];

function getAcademyDetails(exam: string, service: string, manualAcademy: string): AcademyDetails {
  if (!exam || !service) return { academy: '', commission: '', path: 'Select exam and service above.' };

  if (exam === 'NDA') {
    if (service === 'Army') return { academy: 'NDA, Pune & IMA, Dehradun', commission: 'PC', path: 'Phase 1: 3 Yrs at NDA, Pune → Phase 2: 1 Yr at IMA, Dehradun (Total: 4 Years)' };
    if (service === 'Navy' || service === 'NA') return { academy: 'NDA, Pune & INA, Ezhimala', commission: 'PC', path: 'Phase 1: 3 Yrs at NDA, Pune → Phase 2: 1 Yr at INA, Ezhimala (Total: 4 Years)' };
    if (service === 'Air Force') return { academy: 'NDA, Pune & AFA, Dundigal', commission: 'PC', path: 'Phase 1: 3 Yrs at NDA, Pune → Phase 2: 1.5 Yrs at AFA, Dundigal (Total: 4.5 Years)' };
  } else if (exam === 'CDS') {
    if (service === 'Army') {
      if (manualAcademy === 'IMA') return { academy: 'IMA, Dehradun', commission: 'PC', path: '1.5 Yrs at IMA, Dehradun' };
      if (manualAcademy === 'OTA') return { academy: 'OTA, Chennai', commission: 'SSC', path: '49 Weeks at OTA, Chennai' };
      return { academy: '', commission: '', path: 'Choose IMA or OTA below.' };
    }
    if (service === 'Navy') return { academy: 'INA, Ezhimala', commission: 'PC', path: '~1 Yr at INA, Ezhimala' };
    if (service === 'Air Force') return { academy: 'AFA, Dundigal', commission: 'PC', path: '74 Weeks at AFA, Dundigal' };
  } else if (exam === 'AFCAT') {
    return { academy: 'AFA, Dundigal', commission: 'SSC', path: '74 Weeks at AFA, Dundigal' };
  } else if (exam === 'CAPF') {
    return { academy: 'CAPF Academies (CRPF/BSF/CISF/ITBP/SSB)', commission: 'PC', path: 'Assistant Commandant (Group A Gazetted Officer)' };
  }
  return { academy: '', commission: '', path: 'Not assigned' };
}

export default function ProfilePage() {
  const {
    user,
    profile,
    loading: authLoading,
    updateLocalProfile,
    setTargetExamPreference,
  } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [stats, setStats] = useState<ProfileStats | null>(null);

  const rawTab = searchParams.get('tab');
  const highlightImport = searchParams.get('import') === '1';
  const activeTab: ProfileTab = highlightImport
    ? 'backup'
    : (PROFILE_TABS as readonly string[]).includes(rawTab ?? '')
      ? (rawTab as ProfileTab)
      : 'backup';

  const setActiveTab = (next: string) => {
    const params = new URLSearchParams(searchParams);
    params.set('tab', next);
    if (next !== 'backup') params.delete('import');
    setSearchParams(params, { replace: true });
  };

  const [fullName, setFullName] = useState('');
  const [targetExam, setTargetExam] = useState('');
  const [targetService, setTargetService] = useState('');
  const [selectedAcademyChoice, setSelectedAcademyChoice] = useState('');

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingGoals, setIsSavingGoals] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileMessage, setProfileMessage] = useState('');
  const [goalsMessage, setGoalsMessage] = useState('');

  const details = getAcademyDetails(targetExam, targetService, selectedAcademyChoice);

  const refreshStats = () => {
    fetchProfileStats(user?.id).then((nextStats) => setStats(nextStats));
  };

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    setStats(null);
    fetchProfileStats(user?.id).then((nextStats) => {
      if (active) setStats(nextStats);
    });
    return () => {
      active = false;
    };
  }, [authLoading, user?.id]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    (async () => {
      const goalPrefs = await getMeta<LocalGoalPrefs>('goalPrefs', {});
      if (!active) return;
      setFullName(profile?.full_name || 'Aspirant');
      const exam = profile?.target_exam || '';
      setTargetExam(exam);
      setTargetService(goalPrefs.target_service || '');
      if (exam === 'CDS' && goalPrefs.target_service === 'Army') {
        if (goalPrefs.target_academy?.includes('IMA')) setSelectedAcademyChoice('IMA');
        if (goalPrefs.target_academy?.includes('OTA')) setSelectedAcademyChoice('OTA');
      }
      setLoadingProfile(false);
    })();
    return () => {
      active = false;
    };
  }, [authLoading, profile]);

  const savePersonalInfo = async () => {
    setIsSavingProfile(true);
    setProfileMessage('');
    try {
      await updateLocalProfile({ full_name: fullName.trim() || 'Aspirant' });
      setProfileMessage('Profile saved locally.');
      setTimeout(() => setProfileMessage(''), 3000);
    } catch (err) {
      console.error(err);
      setProfileMessage('Failed to save. Try again.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const saveGoals = async () => {
    setIsSavingGoals(true);
    setGoalsMessage('');
    try {
      const validExam =
        targetExam === 'CDS' || targetExam === 'NDA' || targetExam === 'AFCAT' || targetExam === 'CAPF'
          ? (targetExam as ExamType)
          : null;
      await updateLocalProfile({ target_exam: validExam });
      await setMeta<LocalGoalPrefs>('goalPrefs', {
        target_service: targetService,
        target_academy: details.academy,
        commission_type: details.commission,
      });
      setTargetExamPreference(validExam);
      setGoalsMessage('Preferences saved locally.');
      setTimeout(() => setGoalsMessage(''), 3000);
    } catch (err) {
      console.error(err);
      setGoalsMessage('Failed to save. Try again.');
    } finally {
      setIsSavingGoals(false);
    }
  };

  const resetPreferences = async () => {
    setIsResetting(true);
    setGoalsMessage('');
    try {
      await updateLocalProfile({ target_exam: null });
      await setMeta<LocalGoalPrefs>('goalPrefs', {});
      setTargetExam('');
      setTargetExamPreference(null);
      setTargetService('');
      setSelectedAcademyChoice('');
      setGoalsMessage('Preferences reset.');
      setTimeout(() => setGoalsMessage(''), 3000);
    } catch (err) {
      console.error(err);
      setGoalsMessage('Failed to reset. Try again.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleExamChange = (newExam: string) => {
    setTargetExam(newExam);
    setTargetService('');
    setSelectedAcademyChoice('');
  };

  const clearLocalProgress = async () => {
    try {
      await db.transaction(
        'rw',
        [db.attempts, db.bookmarks, db.bookmarkFolders, db.meta],
        async () => {
          await db.attempts.clear();
          await db.bookmarks.clear();
          await db.bookmarkFolders.clear();
          await setMeta('streakDates', []);
        },
      );
      localStorage.removeItem('squadprep_results');
      window.dispatchEvent(new CustomEvent('squadprep:data-restored'));
      window.dispatchEvent(new CustomEvent('squadprep:streak-updated'));
      refreshStats();
      toast.success('Local test history, bookmarks, and streak cleared.');
    } catch (err) {
      console.error('Failed to clear local progress:', err);
      toast.error('Failed to clear local data.');
    }
  };

  const displayName = fullName || 'Aspirant';
  const initials = displayName
    .split(' ')
    .filter(Boolean)
    .map((n: string) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2) || 'AS';

  if (loadingProfile) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-muted-foreground">Loading your profile…</div>;
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Profile & Backup"
        description="Manage your display name, target defence exams, optional AI key, and progress backups on SquadPrep."
        noIndex
      />
      <div className="container mx-auto px-4 max-w-2xl">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground">Profile &amp; Settings</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Everything stays private on this device—no account or cloud login needed.
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-3 mb-6">
            <TabsTrigger value="backup" className="text-xs sm:text-sm">Backup &amp; Data</TabsTrigger>
            <TabsTrigger value="profile" className="text-xs sm:text-sm">Profile &amp; Exam</TabsTrigger>
            <TabsTrigger value="ai" className="text-xs sm:text-sm">AI Key (Optional)</TabsTrigger>
          </TabsList>

          {/* ─── TAB 1: BACKUP & DATA ───────────────────────────────────────── */}
          <TabsContent value="backup" className="space-y-6 mt-0">
            <DataBackupPanel
              highlightImport={highlightImport}
              onRestored={() => {
                refreshStats();
                if (highlightImport) {
                  const next = new URLSearchParams(searchParams);
                  next.delete('import');
                  setSearchParams(next, { replace: true });
                }
              }}
            />

            <div className="border border-destructive/30 bg-destructive/5 rounded-xl p-5">
              <div className="flex items-center gap-2.5 mb-3">
                <ShieldAlert className="w-4 h-4 text-destructive shrink-0" />
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Clear Saved Progress</h2>
                  <p className="text-xs text-muted-foreground">
                    Export a backup above first—downloaded question packs stay intact.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <p className="text-xs text-muted-foreground">
                  Deletes test history, bookmarks, folders, and streak from this device.
                </p>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5 mr-1.5" />
                      Clear Progress
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Clear all local progress?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This permanently removes your attempts, bookmarks, and streak from this device unless you have exported a backup JSON file.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={clearLocalProgress}
                        className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      >
                        Clear Progress
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          </TabsContent>

          {/* ─── TAB 2: PROFILE & EXAM ──────────────────────────────────────── */}
          <TabsContent value="profile" className="space-y-6 mt-0">
            {/* Personal Info & Compact Snapshot */}
            <div className="border border-border rounded-xl p-6 bg-card shadow-sm space-y-5">
              <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center text-xl font-bold text-primary border-2 border-muted shrink-0 select-none">
                  {initials}
                </div>
                <div className="flex-1 w-full min-w-0 space-y-2">
                  <label htmlFor="profile-display-name" className="block text-xs font-medium text-muted-foreground">
                    Display Name
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="profile-display-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Aspirant"
                      className="flex-1 px-3 py-2 text-sm border border-border rounded-md bg-background focus:ring-2 focus:ring-primary/20 outline-none"
                    />
                    <Button onClick={savePersonalInfo} disabled={isSavingProfile} size="sm" className="shrink-0">
                      {isSavingProfile ? 'Saving…' : 'Save'}
                    </Button>
                  </div>
                  {profileMessage && (
                    <p className={`text-xs font-medium ${profileMessage.includes('Failed') ? 'text-destructive' : 'text-success'}`}>
                      {profileMessage}
                    </p>
                  )}
                </div>
              </div>

              {stats && (
                <div className="pt-4 border-t border-border/60 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-4">
                    <span className="text-muted-foreground">
                      Tests Taken: <strong className="text-foreground">{stats.totalQuizzes}</strong>
                    </span>
                    <span className="text-muted-foreground/50">·</span>
                    <span className="text-muted-foreground">
                      Overall Accuracy:{' '}
                      <strong className="text-foreground">
                        {stats.totalQuizzes > 0 ? `${stats.accuracy}%` : '—'}
                      </strong>
                    </span>
                  </div>
                  <Link to="/dashboard" className="font-medium text-primary hover:underline">
                    View Dashboard →
                  </Link>
                </div>
              )}
            </div>

            {/* Service & Academy Preferences */}
            <div className="border border-border rounded-xl p-6 bg-card shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                <h2 className="text-base font-semibold text-foreground">Target Service &amp; Academy</h2>
                <Link
                  to="/goals"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  Exam Countdown &amp; Daily Goals →
                </Link>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Target Exam</label>
                    <select
                      value={targetExam}
                      onChange={(e) => handleExamChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background focus:ring-2 focus:ring-primary/20 outline-none"
                    >
                      <option value="">Select Target Exam…</option>
                      <option value="CDS">CDS</option>
                      <option value="NDA">NDA</option>
                      <option value="AFCAT">AFCAT</option>
                      <option value="CAPF">CAPF</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Target Service</label>
                    <select
                      value={targetService}
                      onChange={(e) => setTargetService(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background focus:ring-2 focus:ring-primary/20 outline-none"
                    >
                      <option value="">Select Target Service…</option>
                      {targetExam === 'NDA' && (
                        <>
                          <option value="Army">Army</option>
                          <option value="Navy">Navy / NA</option>
                          <option value="Air Force">Air Force</option>
                        </>
                      )}
                      {targetExam === 'CDS' && (
                        <>
                          <option value="Army">Army</option>
                          <option value="Navy">Navy</option>
                          <option value="Air Force">Air Force</option>
                        </>
                      )}
                      {targetExam === 'AFCAT' && <option value="Air Force">Air Force</option>}
                      {targetExam === 'CAPF' && <option value="CAPF">CAPF (AC)</option>}
                    </select>
                  </div>
                </div>

                {targetExam === 'CDS' && targetService === 'Army' && (
                  <div className="pt-1">
                    <label className="block text-xs font-medium text-muted-foreground mb-2">Target Academy</label>
                    <div className="flex flex-wrap gap-5 items-center">
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="radio"
                          name="academyChoice"
                          value="IMA"
                          checked={selectedAcademyChoice === 'IMA'}
                          onChange={(e) => setSelectedAcademyChoice(e.target.value)}
                          className="accent-primary w-4 h-4"
                        />
                        <span>IMA (Indian Military Academy)</span>
                      </label>
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="radio"
                          name="academyChoice"
                          value="OTA"
                          checked={selectedAcademyChoice === 'OTA'}
                          onChange={(e) => setSelectedAcademyChoice(e.target.value)}
                          className="accent-primary w-4 h-4"
                        />
                        <span>OTA (Officers Training Academy)</span>
                      </label>
                    </div>
                  </div>
                )}

                {details.academy && (
                  <div className="rounded-lg border border-border bg-muted/25 p-3.5 space-y-1 text-xs">
                    <p className="font-semibold text-foreground">
                      {details.academy}{' '}
                      <span className="font-normal text-muted-foreground">
                        · {details.commission === 'PC' ? 'Permanent Commission (PC)' : 'Short Service Commission (SSC)'}
                      </span>
                    </p>
                    <p className="text-muted-foreground">{details.path}</p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-border/50">
                <Button onClick={saveGoals} disabled={isSavingGoals || isResetting} size="sm">
                  {isSavingGoals ? 'Saving…' : 'Save Preferences'}
                </Button>

                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isSavingGoals || isResetting}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      {isResetting ? 'Resetting…' : 'Reset'}
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Reset exam preferences?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This clears your target exam, service, and academy. Your test history and bookmarks stay untouched.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={resetPreferences}>Reset</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>

                {goalsMessage && (
                  <span className={`text-xs font-medium ${goalsMessage.includes('Failed') ? 'text-destructive' : 'text-success'}`}>
                    {goalsMessage}
                  </span>
                )}
              </div>
            </div>
          </TabsContent>

          {/* ─── TAB 3: OPTIONAL LOCAL AI KEY (BYOK) ────────────────────────── */}
          <TabsContent value="ai" className="mt-0">
            <ByokSettingsCard />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
