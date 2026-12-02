import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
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
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useAuth } from '@/context/AuthContext';
import { fetchProfileStats, type ProfileStats } from '@/lib/quiz-utils';
import {
  RotateCcw,
  ShieldAlert,
  Trash2,
  HardDrive,
  FileEdit,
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
  const [stats, setStats] = useState<ProfileStats | null>(null);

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
      setGoalsMessage('Goals saved locally.');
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
    return <div className="min-h-screen flex items-center justify-center font-medium">Loading your profile...</div>;
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8">
      <SEO
        title="Profile & Backup"
        description="Manage your display name, target defence exams, and progress backups on SquadPrep."
        noIndex
      />
      <div className="container mx-auto px-4 max-w-4xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Profile &amp; Backup</h1>
            <p className="text-xs text-muted-foreground mt-1">
              Your profile and study progress are saved privately on your device — no account needed.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link to="/offline-exams">
                <HardDrive className="w-4 h-4" />
                Offline Library
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <Link to="/contribute">
                <FileEdit className="w-4 h-4" />
                Add or Fix a Question
              </Link>
            </Button>
          </div>
        </div>

        <div className="max-w-2xl mx-auto space-y-6">
          {/* ─── Backup & Transfer Progress ────── */}
          <DataBackupPanel onRestored={refreshStats} />

          {/* ─── Optional Local AI Key (BYOK) ──── */}
          <ByokSettingsCard />

          {/* ─── Personal Information ─────────────────────────── */}
          <div className="border border-border rounded-xl p-6 bg-card shadow-sm">
            <h2 className="text-lg font-semibold border-b border-border/50 pb-3 mb-6">Your Profile</h2>

            <div className="flex flex-col sm:flex-row gap-6 items-start">
              <div className="flex justify-center sm:justify-start w-full sm:w-auto shrink-0">
                <div className="w-24 h-24 rounded-full bg-primary/10 flex items-center justify-center text-3xl font-bold text-primary border-4 border-muted shadow-sm select-none">
                  {initials}
                </div>
              </div>

              <div className="flex-1 space-y-4 w-full min-w-0">
                <div>
                  <label className="block text-sm font-medium mb-1 text-foreground">Display Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aspirant"
                    className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1 text-muted-foreground">Where Your Data Lives</label>
                  <input
                    type="text"
                    readOnly
                    value="Saved privately on your device (No cloud account needed)"
                    className="w-full px-3 py-2 text-sm border border-border rounded-md bg-muted text-muted-foreground cursor-not-allowed opacity-80"
                  />
                </div>
              </div>
            </div>

            {/* Performance Snapshot row */}
            <div className="mt-6 bg-background border border-border rounded-lg p-5">
              <h3 className="text-base font-semibold text-foreground mb-4">Performance Snapshot</h3>

              {!stats ? (
                <div className="py-4 text-center">
                  <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <p className="text-xs text-muted-foreground animate-pulse">Loading stats...</p>
                </div>
              ) : stats.totalQuizzes === 0 ? (
                <div className="text-center py-4">
                  <p className="text-muted-foreground text-sm mb-3">You haven&apos;t taken any tests yet.</p>
                  <Button asChild size="sm">
                    <Link to="/exams">Take a Test</Link>
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex justify-between items-center bg-muted/30 p-3 rounded-md">
                    <span className="text-sm font-medium text-muted-foreground">Total Tests Taken</span>
                    <span className="text-lg font-bold text-foreground">{stats.totalQuizzes}</span>
                  </div>

                  <div className="flex justify-between items-center bg-muted/30 p-3 rounded-md">
                    <span className="text-sm font-medium text-muted-foreground">Overall Accuracy</span>
                    <span
                      className={`text-lg font-bold ${
                        stats.accuracy < 50
                          ? 'text-destructive'
                          : stats.accuracy < 70
                            ? 'text-warning'
                            : stats.accuracy < 80
                              ? 'text-blue-500'
                              : 'text-success'
                      }`}
                    >
                      {stats.accuracy}%
                    </span>
                  </div>

                  <div className="sm:col-span-2">
                    <Button asChild variant="outline" className="w-full">
                      <Link to="/dashboard">View Full Dashboard</Link>
                    </Button>
                  </div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-6 pt-4 border-t border-border/50">
              <Button onClick={savePersonalInfo} disabled={isSavingProfile} className="min-w-[140px]">
                {isSavingProfile ? 'Saving...' : 'Save Profile'}
              </Button>
              {profileMessage && (
                <span className={`text-sm font-medium ${profileMessage.includes('Failed') ? 'text-destructive' : 'text-success'}`}>
                  {profileMessage}
                </span>
              )}
            </div>
          </div>

          {/* ─── Goal Tracking & Service Selection ────────────── */}
          <div className="border border-border rounded-xl p-6 bg-card shadow-sm">
            <h2 className="text-lg font-semibold border-b pb-3 mb-4 flex justify-between items-center">
              <span>Goal Tracking &amp; Service Selection</span>
            </h2>

            <div className="space-y-5">
              <div>
                <label className="block text-sm font-medium mb-1">Target Exam</label>
                <select
                  value={targetExam}
                  onChange={(e) => handleExamChange(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                >
                  <option value="">Select Target Exam...</option>
                  <option value="CDS">CDS</option>
                  <option value="NDA">NDA</option>
                  <option value="AFCAT">AFCAT</option>
                  <option value="CAPF">CAPF</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Target Service</label>
                <select
                  value={targetService}
                  onChange={(e) => setTargetService(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                >
                  <option value="">Select Target Service...</option>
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

              {targetExam === 'CDS' && targetService === 'Army' && (
                <div className="pt-2">
                  <label className="block text-sm font-medium mb-2">Target Academy</label>
                  <div className="flex gap-6 items-center">
                    <label className="flex items-center gap-2 text-sm cursor-pointer group">
                      <input
                        type="radio"
                        name="academyChoice"
                        value="IMA"
                        checked={selectedAcademyChoice === 'IMA'}
                        onChange={(e) => setSelectedAcademyChoice(e.target.value)}
                        className="accent-primary w-4 h-4"
                      />
                      <span className="group-hover:text-primary transition-colors">IMA (Indian Military Academy)</span>
                    </label>
                    <label className="flex items-center gap-2 text-sm cursor-pointer group">
                      <input
                        type="radio"
                        name="academyChoice"
                        value="OTA"
                        checked={selectedAcademyChoice === 'OTA'}
                        onChange={(e) => setSelectedAcademyChoice(e.target.value)}
                        className="accent-primary w-4 h-4"
                      />
                      <span className="group-hover:text-primary transition-colors">OTA (Officers Training Academy)</span>
                    </label>
                  </div>
                </div>
              )}

              {details.academy && (
                <div className="mt-4 grid grid-cols-2 gap-4">
                  <div className="border border-green-500/20 bg-green-500/5 rounded-md p-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-green-600 mb-1 block">
                      Assigned Academy
                    </span>
                    <p className="text-sm font-semibold text-foreground/90">{details.academy}</p>
                  </div>
                  <div className="border border-blue-500/20 bg-blue-500/5 rounded-md p-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600 mb-1 block">
                      Commission Type
                    </span>
                    <p className="text-sm font-semibold text-foreground/90">
                      {details.commission === 'PC' ? 'Permanent Commission (PC)' : 'Short Service Commission (SSC)'}
                    </p>
                  </div>
                </div>
              )}

              <div className="border-l-4 border-primary bg-primary/5 rounded-r-md p-4 flex flex-col justify-center min-h-[60px]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary/80 mb-1">
                  Expected Training Path
                </span>
                <p className="text-sm font-semibold text-foreground/90">{details.path}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 mt-6 pt-4 border-t border-border/50">
              <Button onClick={saveGoals} disabled={isSavingGoals || isResetting} className="min-w-[140px]">
                {isSavingGoals ? 'Saving...' : 'Save Goals'}
              </Button>

              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    disabled={isSavingGoals || isResetting}
                    className="text-muted-foreground hover:text-destructive hover:border-destructive/30"
                  >
                    <RotateCcw className="w-4 h-4 mr-2" />
                    {isResetting ? 'Resetting...' : 'Reset Preferences'}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Reset exam preferences?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will clear your target exam, service, and academy. Your test history and bookmarks are not affected.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={resetPreferences}>Reset</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              {goalsMessage && (
                <span className={`text-sm font-medium ${goalsMessage.includes('Failed') ? 'text-destructive' : 'text-success'}`}>
                  {goalsMessage}
                </span>
              )}
            </div>
          </div>

          {/* ─── Danger Zone ─────────────────────────────────── */}
          <div className="border border-destructive/40 bg-destructive/5 rounded-xl p-6 shadow-sm">
            <div className="flex items-center gap-3 mb-4">
              <ShieldAlert className="w-5 h-5 text-destructive shrink-0" />
              <div>
                <h2 className="text-lg font-semibold text-foreground">Danger Zone</h2>
                <p className="text-xs text-muted-foreground">
                  Export a backup above before clearing local progress.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-lg bg-background border border-border">
              <div>
                <p className="text-sm font-medium text-foreground">Clear saved progress</p>
                <p className="text-xs text-muted-foreground">
                  Deletes test history, bookmarks, folders, and streak from this device (downloaded question packs stay intact).
                </p>
              </div>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="text-destructive hover:text-destructive border-destructive/30 hover:bg-destructive/10"
                  >
                    <Trash2 className="w-4 h-4 mr-2" />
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
        </div>
      </div>
    </div>
  );
}
