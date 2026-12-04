import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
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
  Brain,
} from 'lucide-react';
import { useState } from 'react';
import { useTheme } from '@/context/ThemeContext';
import { useAuth, type LocalAuthUser } from '@/context/AuthContext';
import { useExam } from '@/context/ExamContext';
import type { ExamType } from '@/types/exam';
import { examTypeToSlug } from '@/lib/exam-routing';
import NotificationBell from '@/components/NotificationBell';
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

const EXAMS: { value: ExamType; label: string; soon?: boolean }[] = [
  { value: 'CDS', label: 'CDS' },
  { value: 'NDA', label: 'NDA' },
  { value: 'AFCAT', label: 'AFCAT' },
  { value: 'CAPF', label: 'CAPF', soon: true },
];

function userInitials(user: LocalAuthUser): string {
  const name: string = user.user_metadata?.full_name || '';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return 'AS';
}

function AccountMenu({ user }: { user: LocalAuthUser }) {
  const { currentStreak } = useStreak();
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="Profile and settings menu"
          className="rounded-full transition-shadow hover:ring-2 hover:ring-border focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
              {userInitials(user)}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground truncate">
              {user.user_metadata?.full_name || 'Aspirant'}
            </span>
            {currentStreak > 0 && (
              <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-orange-600 dark:text-orange-400 shrink-0">
                <Flame className="w-3.5 h-3.5 fill-current" />
                {currentStreak}d
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">Saved locally on device</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer py-2 text-sm">
          <Link to="/profile">
            <User className="w-4 h-4 mr-2 text-muted-foreground" />
            Profile &amp; Backup
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer py-2 text-sm">
          <Link to="/offline-exams">
            <HardDrive className="w-4 h-4 mr-2 text-muted-foreground" />
            Offline Library
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer py-2 text-sm">
          <Link to="/contribute">
            <FileEdit className="w-4 h-4 mr-2 text-muted-foreground" />
            Contribute Questions
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const { user, loading } = useAuth();
  const { theme, setTheme } = useTheme();
  const { selectedExam, setSelectedExam } = useExam();
  const [isExamHovered, setIsExamHovered] = useState(false);
  const [isToolsHovered, setIsToolsHovered] = useState(false);
  const recallDue = useRecallDueCount();

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark');

  const isToolsActive = ['/mistakes', '/goals', '/bookmarks', '/offline-exams', '/contribute'].includes(
    location.pathname,
  );

  const navLinkClass = (active: boolean) =>
    `px-3 py-1.5 text-sm font-medium transition-colors rounded-md ${
      active
        ? 'text-foreground font-semibold'
        : 'text-muted-foreground hover:text-foreground'
    }`;

  return (
    <header className="fixed inset-x-0 top-0 z-50 w-full border-b border-border/80 bg-background/85 backdrop-blur-md">
      <div className="container mx-auto px-4 h-14 flex items-center justify-between gap-4">
        {/* Left: Back + Brand */}
        <div className="flex items-center gap-2 shrink-0">
          {location.pathname !== '/' && (
            <button
              onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
              title="Back"
              aria-label="Go back"
              className="hidden sm:flex items-center gap-0.5 px-1.5 py-1.5 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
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

        {/* Desktop Nav — 4 clean primary items */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Main navigation">
          {/* 1. Exams */}
          <div onMouseEnter={() => setIsExamHovered(true)} onMouseLeave={() => setIsExamHovered(false)}>
            <DropdownMenu modal={false} open={isExamHovered} onOpenChange={setIsExamHovered}>
              <DropdownMenuTrigger asChild>
                <button
                  onClick={() => {
                    setIsExamHovered(false);
                    navigate('/exams');
                  }}
                  className={`flex items-center gap-1 ${navLinkClass(location.pathname.startsWith('/exams'))}`}
                >
                  Exams
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-44">
                <DropdownMenuItem
                  onClick={() => {
                    setIsExamHovered(false);
                    navigate('/exams');
                  }}
                  className="cursor-pointer font-medium text-primary"
                >
                  All Exams Overview
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {EXAMS.map((e) => (
                  <DropdownMenuItem
                    key={e.value}
                    onClick={() => {
                      setSelectedExam(e.value);
                      setIsExamHovered(false);
                      navigate(`/exams/${examTypeToSlug(e.value)}`);
                    }}
                    className="cursor-pointer flex items-center justify-between gap-2"
                  >
                    <span>{e.label}</span>
                    {e.soon && (
                      <span className="text-[11px] text-muted-foreground font-normal">Soon</span>
                    )}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* 2. Dashboard */}
          <Link to="/dashboard" className={navLinkClass(location.pathname === '/dashboard')}>
            Dashboard
          </Link>

          {/* 3. Recall */}
          <Link
            to="/recall"
            className={`inline-flex items-center gap-1.5 ${navLinkClass(location.pathname === '/recall')}`}
          >
            Recall
            {recallDue > 0 && (
              <span
                title={`${recallDue} card${recallDue === 1 ? '' : 's'} due`}
                className="text-[11px] font-semibold tabular-nums text-cta"
              >
                ({recallDue > 99 ? '99+' : recallDue})
              </span>
            )}
          </Link>

          {/* 4. Study Tools Dropdown */}
          <div onMouseEnter={() => setIsToolsHovered(true)} onMouseLeave={() => setIsToolsHovered(false)}>
            <DropdownMenu modal={false} open={isToolsHovered} onOpenChange={setIsToolsHovered}>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className={`flex items-center gap-1 ${navLinkClass(isToolsActive)}`}
                >
                  Study Tools
                  <ChevronDown className="w-3.5 h-3.5 opacity-70" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem asChild className="cursor-pointer py-2">
                  <Link to="/mistakes" onClick={() => setIsToolsHovered(false)}>
                    <AlertCircle className="w-4 h-4 mr-2 text-muted-foreground" />
                    Mistake &amp; Speed Vault
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="cursor-pointer py-2">
                  <Link to="/goals" onClick={() => setIsToolsHovered(false)}>
                    <CalendarClock className="w-4 h-4 mr-2 text-muted-foreground" />
                    Goals &amp; Countdown
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="cursor-pointer py-2">
                  <Link to="/bookmarks" onClick={() => setIsToolsHovered(false)}>
                    <Bookmark className="w-4 h-4 mr-2 text-muted-foreground" />
                    Bookmarks
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild className="cursor-pointer py-2">
                  <Link to="/offline-exams" onClick={() => setIsToolsHovered(false)}>
                    <HardDrive className="w-4 h-4 mr-2 text-muted-foreground" />
                    Offline Library
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild className="cursor-pointer py-2">
                  <Link to="/contribute" onClick={() => setIsToolsHovered(false)}>
                    <FileEdit className="w-4 h-4 mr-2 text-muted-foreground" />
                    Contribute Questions
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </nav>

        {/* Right Controls — Desktop */}
        <div className="hidden lg:flex items-center gap-1.5 shrink-0">
          <button
            id="theme-toggle"
            onClick={toggleTheme}
            title="Toggle theme"
            aria-label="Toggle color theme"
            className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {user && <NotificationBell />}

          {!loading && user && (
            <div className="ml-1 pl-2 border-l border-border/80 flex items-center">
              <AccountMenu user={user} />
            </div>
          )}
        </div>

        {/* Mobile / Tablet Icon Bar */}
        <div className="flex lg:hidden items-center gap-1">
          <button
            id="theme-toggle-mobile"
            onClick={toggleTheme}
            title="Toggle theme"
            aria-label="Toggle color theme"
            className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          {user && <NotificationBell />}
          <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
            <DropdownMenuTrigger asChild>
              <button
                className="p-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/70 transition-colors"
                aria-label={open ? 'Close menu' : 'Open menu'}
              >
                {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Practice Exams
              </DropdownMenuLabel>
              <DropdownMenuItem
                className={`cursor-pointer text-sm py-2 font-medium text-primary ${location.pathname === '/exams' ? 'bg-primary/10' : ''}`}
                onClick={() => {
                  setOpen(false);
                  navigate('/exams');
                }}
              >
                All Exams Overview →
              </DropdownMenuItem>
              <div className="grid grid-cols-2 gap-1 px-2 py-1">
                {EXAMS.map((e) => (
                  <button
                    key={e.value}
                    type="button"
                    onClick={() => {
                      setSelectedExam(e.value);
                      setOpen(false);
                      navigate(`/exams/${examTypeToSlug(e.value)}`);
                    }}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-medium text-left flex items-center justify-between gap-1 transition-colors ${
                      location.pathname.startsWith('/exams') && selectedExam === e.value
                        ? 'bg-primary/10 text-primary'
                        : 'text-foreground hover:bg-muted'
                    }`}
                  >
                    <span>{e.label}</span>
                    {e.soon && (
                      <span className="text-[10px] text-muted-foreground font-normal">Soon</span>
                    )}
                  </button>
                ))}
              </div>

              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Study &amp; Revision
              </DropdownMenuLabel>
              <DropdownMenuItem asChild className="cursor-pointer text-sm py-2">
                <Link to="/dashboard">Dashboard</Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer text-sm py-2">
                <Link to="/recall" className="flex items-center justify-between w-full">
                  <span className="inline-flex items-center gap-2">
                    <Brain className="w-4 h-4 text-muted-foreground" />
                    Recall
                  </span>
                  {recallDue > 0 && (
                    <span className="text-xs font-semibold text-cta">{recallDue} due</span>
                  )}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer text-sm py-2">
                <Link to="/mistakes">
                  <AlertCircle className="w-4 h-4 mr-2 text-muted-foreground" />
                  Mistake &amp; Speed Vault
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer text-sm py-2">
                <Link to="/goals">
                  <CalendarClock className="w-4 h-4 mr-2 text-muted-foreground" />
                  Goals &amp; Countdown
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer text-sm py-2">
                <Link to="/bookmarks">
                  <Bookmark className="w-4 h-4 mr-2 text-muted-foreground" />
                  Bookmarks
                </Link>
              </DropdownMenuItem>

              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Library &amp; Settings
              </DropdownMenuLabel>
              <DropdownMenuItem asChild className="cursor-pointer text-sm py-2">
                <Link to="/offline-exams">
                  <HardDrive className="w-4 h-4 mr-2 text-muted-foreground" />
                  Offline Library
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild className="cursor-pointer text-sm py-2">
                <Link to="/contribute">
                  <FileEdit className="w-4 h-4 mr-2 text-muted-foreground" />
                  Contribute Questions
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {!loading && user && (
            <div className="ml-0.5 shrink-0">
              <AccountMenu user={user} />
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
