import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  User,
  Menu,
  X,
  Sun,
  Moon,
  ChevronDown,
  Bookmark,
  ChevronLeft,
  Flame,
  HardDrive,
  FileEdit,
  AlertCircle,
  CalendarClock,
} from 'lucide-react';
import { useState } from 'react';
import { useTheme } from '@/context/ThemeContext';
import { useAuth, type LocalAuthUser } from '@/context/AuthContext';
import { useExam } from '@/context/ExamContext';
import type { ExamType } from '@/types/exam';
import { examTypeToSlug } from '@/lib/exam-routing';
import NotificationBell from '@/components/NotificationBell';
import InstallPWAButton from '@/components/InstallPWAButton';
import { useStreak } from '@/hooks/useStreak';
import { useRecallDueCount } from '@/hooks/useRecallDue';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

const EXAMS: { value: ExamType; label: string }[] = [
  { value: 'CDS', label: 'CDS' },
  { value: 'NDA', label: 'NDA' },
  { value: 'AFCAT', label: 'AFCAT' },
];

function userInitials(user: LocalAuthUser): string {
  const name: string = user.user_metadata?.full_name || '';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return 'AS';
}

interface AccountMenuProps {
  user: LocalAuthUser;
  showStreak?: boolean;
}

function AccountMenu({ user, showStreak = false }: AccountMenuProps) {
  const { currentStreak } = useStreak();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="Local profile menu"
          className="rounded-full transition-shadow hover:ring-2 hover:ring-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
              {userInitials(user)}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="text-[15px] font-semibold text-foreground truncate">
            {user.user_metadata?.full_name || 'Aspirant'}
          </div>
          <div className="text-[12px] text-muted-foreground truncate">Local Offline Profile</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {showStreak && currentStreak > 0 && (
          <DropdownMenuItem
            asChild
            className="cursor-pointer text-[15px] py-2 text-orange-600 dark:text-orange-500 focus:text-orange-600 dark:focus:text-orange-500 focus:bg-orange-500/10"
          >
            <Link to="/dashboard">
              <Flame className="w-4 h-4 mr-2 fill-orange-500 text-orange-500" />
              {currentStreak}-day streak
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild className="cursor-pointer text-[15px] py-2">
          <Link to="/profile">
            <User className="w-4 h-4 mr-2" />
            Profile &amp; Backup
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer text-[15px] py-2">
          <Link to="/dashboard">
            <BarChart3 className="w-4 h-4 mr-2" />
            Dashboard
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer text-[15px] py-2">
          <Link to="/bookmarks">
            <Bookmark className="w-4 h-4 mr-2" />
            Bookmarks
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer text-[15px] py-2">
          <Link to="/mistakes">
            <AlertCircle className="w-4 h-4 mr-2" />
            Mistake Vault
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer text-[15px] py-2">
          <Link to="/goals">
            <CalendarClock className="w-4 h-4 mr-2" />
            Goals &amp; Countdown
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer text-[15px] py-2">
          <Link to="/offline-exams">
            <HardDrive className="w-4 h-4 mr-2" />
            Offline Library &amp; Sync
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer text-[15px] py-2">
          <Link to="/contribute">
            <FileEdit className="w-4 h-4 mr-2" />
            Question Editor (PR)
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StreakBadge() {
  const { currentStreak } = useStreak();
  if (currentStreak <= 0) return null;

  return (
    <Link
      to="/dashboard"
      title={`Active streak: ${currentStreak} day${currentStreak > 1 ? 's' : ''}! Keep it up!`}
      className="flex items-center gap-0.5 px-2 py-1 rounded-md text-orange-600 dark:text-orange-500 hover:bg-orange-50 dark:hover:bg-orange-950/20 transition-colors text-sm font-semibold shrink-0"
    >
      <Flame className="w-4 h-4 fill-orange-500 text-orange-500 animate-pulse" />
      <span>{currentStreak}</span>
    </Link>
  );
}

export default function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { user, loading } = useAuth();
  const { theme, setTheme } = useTheme();
  const { selectedExam, setSelectedExam } = useExam();
  const [isMockHovered, setIsMockHovered] = useState(false);
  const recallDue = useRecallDueCount();
  const recallDueBadge =
    recallDue > 0 ? (
      <span
        title={`${recallDue} card${recallDue === 1 ? '' : 's'} due for review`}
        className="ml-1.5 inline-flex items-center justify-center rounded-full bg-cta/10 px-1.5 py-0.5 text-[10px] font-bold leading-none text-cta"
      >
        {recallDue > 99 ? '99+' : recallDue}
      </span>
    ) : null;

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  return (
    <header className="fixed inset-x-0 top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md transition-all">
      <div className="container mx-auto px-4 h-14 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 shrink-0">
          {location.pathname !== '/' && (
            <button
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
              title="Back"
              aria-label="Go back"
              className="hidden sm:flex items-center gap-1 px-2 py-1.5 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          )}
          <Link
            to="/"
            aria-label="SquadPrep home"
            className="font-heading italic font-extrabold text-2xl leading-none tracking-tight"
          >
            <span className="text-brand-mark">Squad</span>
            <span className="text-cta">Prep</span>
          </Link>
        </div>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1">
          <Link
            to="/"
            className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              location.pathname === '/'
                ? 'bg-brand-mark/10 text-brand-mark'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            Home
          </Link>

          {/* Mock Test Dropdown */}
          <div onMouseEnter={() => setIsMockHovered(true)} onMouseLeave={() => setIsMockHovered(false)}>
            <DropdownMenu modal={false} open={isMockHovered} onOpenChange={setIsMockHovered}>
              <DropdownMenuTrigger asChild>
                <button
                  onClick={() => {
                    setIsMockHovered(false);
                    navigate('/exams');
                  }}
                  className={`flex items-center gap-1 px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                    location.pathname.startsWith('/exams')
                      ? 'bg-brand-mark/10 text-brand-mark'
                      : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  }`}
                >
                  Select Exam
                  <ChevronDown className="w-4 h-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {EXAMS.map((e) => (
                  <DropdownMenuItem
                    key={e.value}
                    onClick={() => {
                      setSelectedExam(e.value);
                      setIsMockHovered(false);
                      navigate(`/exams/${examTypeToSlug(e.value)}`);
                    }}
                    className="cursor-pointer transition-colors hover:bg-muted"
                  >
                    {e.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <Link
            to="/offline-exams"
            className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              location.pathname === '/offline-exams'
                ? 'bg-brand-mark/10 text-brand-mark'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            Offline Library
          </Link>

          <Link
            to="/dashboard"
            className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              location.pathname === '/dashboard'
                ? 'bg-brand-mark/10 text-brand-mark'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            Dashboard
          </Link>

          <Link
            to="/recall"
            className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              location.pathname === '/recall'
                ? 'bg-brand-mark/10 text-brand-mark'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            Recall
            {recallDueBadge}
          </Link>

          <Link
            to="/contribute"
            className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${
              location.pathname === '/contribute'
                ? 'bg-brand-mark/10 text-brand-mark'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
            }`}
          >
            Contribute
          </Link>

          <InstallPWAButton variant="button" className="ml-1 h-8 text-xs" />

          {/* Dark/Light toggle */}
          <button
            id="theme-toggle"
            onClick={toggleTheme}
            title="Toggle theme"
            className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user && (
            <div className="flex items-center gap-1 shrink-0">
              <StreakBadge />
              <NotificationBell />
            </div>
          )}

          {!loading && user && (
            <div className="flex items-center ml-1 pl-2 border-l border-border">
              <AccountMenu user={user} />
            </div>
          )}
        </nav>

        {/* Mobile / tablet icon bar */}
        <div className="flex lg:hidden items-center gap-1">
          <button
            id="theme-toggle-mobile"
            onClick={toggleTheme}
            title="Toggle theme"
            className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {user && (
            <div className="shrink-0">
              <NotificationBell />
            </div>
          )}
          <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger asChild>
              <button
                className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                aria-label={open ? 'Close menu' : 'Open menu'}
              >
                {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem
                asChild
                className={`cursor-pointer text-[15px] py-2 ${location.pathname === '/' ? 'bg-brand-mark/10 text-brand-mark' : ''}`}
              >
                <Link to="/">Home</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-semibold uppercase text-muted-foreground">
                Select Exam
              </DropdownMenuLabel>
              <DropdownMenuItem
                className={`cursor-pointer pl-6 text-[15px] py-2 font-medium text-primary ${location.pathname === '/exams' ? 'bg-primary/10' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate('/exams');
                }}
              >
                All Exams Overview →
              </DropdownMenuItem>
              {EXAMS.map((e) => (
                <DropdownMenuItem
                  key={e.value}
                  className={`cursor-pointer pl-6 text-[15px] py-2 ${
                    location.pathname.startsWith('/exams') && selectedExam === e.value
                      ? 'bg-brand-mark/10 text-brand-mark'
                      : ''
                  }`}
                  onClick={() => {
                    setSelectedExam(e.value);
                    navigate(`/exams/${examTypeToSlug(e.value)}`);
                  }}
                >
                  {e.label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                asChild
                className={`cursor-pointer text-[15px] py-2 ${location.pathname === '/offline-exams' ? 'bg-brand-mark/10 text-brand-mark' : ''}`}
              >
                <Link to="/offline-exams">Offline Library</Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className={`cursor-pointer text-[15px] py-2 ${location.pathname === '/dashboard' ? 'bg-brand-mark/10 text-brand-mark' : ''}`}
              >
                <Link to="/dashboard">Dashboard</Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className={`cursor-pointer text-[15px] py-2 ${location.pathname === '/mistakes' ? 'bg-brand-mark/10 text-brand-mark' : ''}`}
              >
                <Link to="/mistakes">Mistake Vault</Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className={`cursor-pointer text-[15px] py-2 ${location.pathname === '/goals' ? 'bg-brand-mark/10 text-brand-mark' : ''}`}
              >
                <Link to="/goals">Goals &amp; Countdown</Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className={`cursor-pointer text-[15px] py-2 ${location.pathname === '/recall' ? 'bg-brand-mark/10 text-brand-mark' : ''}`}
              >
                <Link to="/recall">
                  Recall
                  {recallDueBadge}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                asChild
                className={`cursor-pointer text-[15px] py-2 ${location.pathname === '/contribute' ? 'bg-brand-mark/10 text-brand-mark' : ''}`}
              >
                <Link to="/contribute">Contribute (PR Editor)</Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {!loading && user && (
            <div className="ml-0.5 shrink-0">
              <AccountMenu user={user} showStreak />
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
