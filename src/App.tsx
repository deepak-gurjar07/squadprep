import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, Outlet } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import { ThemeProvider } from "@/context/ThemeContext";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/context/AuthContext";
import { StreakProvider } from "@/context/StreakProvider";
import { AttemptHistoryProvider } from "@/context/AttemptHistoryProvider";
import { ExamProvider } from "@/context/ExamContext";
import Header from "@/components/Header";
import OfflineBanner from "@/components/OfflineBanner";
import MigrationBanner from "@/components/MigrationBanner";
import AskAiFeatureBanner from "@/components/ai/AskAiFeatureBanner";
import QuickTourDialog from "@/components/QuickTourDialog";
import ProtectedRoute from "@/components/ProtectedRoute";
import ScrollToTop from "@/components/ScrollToTop";
import Home from "./pages/Home";
import Footer from "@/components/Footer";
import { NotificationProvider } from "@/context/NotificationProvider";
import ErrorBoundary from "@/components/ErrorBoundary";

const Quiz = lazy(() => import("./pages/Quiz"));
const Result = lazy(() => import("./pages/Result"));
const Solutions = lazy(() => import("./pages/Solutions"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Profile = lazy(() => import("./pages/Profile"));
const Mistakes = lazy(() => import("./pages/Mistakes"));
const Goals = lazy(() => import("./pages/Goals"));
const NotFound = lazy(() => import("./pages/NotFound"));
const About = lazy(() => import("./pages/About"));
const PrivacyPolicy = lazy(() => import("./pages/PrivacyPolicy"));
const TermsOfService = lazy(() => import("./pages/TermsOfService"));
const Contact = lazy(() => import("./pages/Contact"));
const Feedback = lazy(() => import("./pages/Feedback"));
const FAQ = lazy(() => import("./pages/FAQ"));
const Support = lazy(() => import("./pages/Support"));
const ExamsHome = lazy(() => import("./pages/ExamsHome"));
const Recall = lazy(() => import("./pages/Recall"));
const OfflineExams = lazy(() => import("./pages/OfflineExams"));
const Contribute = lazy(() => import("./pages/Contribute"));
const ExamHub = lazy(() => import("./pages/ExamHub"));
const FormulaSheet = lazy(() => import("./pages/FormulaSheet"));
const ExamSection = lazy(() => import("./pages/ExamSection"));
const QuestionDetail = lazy(() => import("./pages/QuestionDetail"));
const ShareResult = lazy(() => import("./pages/ShareResult"));

const queryClient = new QueryClient();
const StaticPyqPractice = lazy(() => import("@/components/StaticPyqPractice"));

function RouteFallback() {
  return (
    <div
      className="flex min-h-[55vh] items-center justify-center px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-primary/25 border-t-primary" />
        <span>Loading…</span>
      </div>
    </div>
  );
}

function LayoutWithHeader() {
  return (
    <NotificationProvider>
      <div className="flex min-h-screen min-w-0 max-w-full flex-col">
        <Header />
        <div className="h-14 shrink-0" aria-hidden="true" />
        <OfflineBanner />
        <MigrationBanner />
        <AskAiFeatureBanner />
        <QuickTourDialog />
        <main className="min-w-0 max-w-full flex-1">
          <Suspense fallback={<RouteFallback />}>
            <Outlet />
          </Suspense>
        </main>
        <Footer />
      </div>
    </NotificationProvider>
  );
}

export default function App() {
  const route = window.location.pathname.replace(/\/+$/, "") || "/";
  if (route === "/pyq-practice") {
    return (
      <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
        <ErrorBoundary>
          <Suspense fallback={<RouteFallback />}>
            <StaticPyqPractice />
          </Suspense>
        </ErrorBoundary>
        <Analytics />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Sonner />
          <ErrorBoundary>
            <BrowserRouter>
              <AuthProvider>
                <StreakProvider>
                  <AttemptHistoryProvider>
                    <ExamProvider>
                      <ScrollToTop />
                      <Suspense fallback={<RouteFallback />}>
                        <Routes>
                        {/* Quiz page — no header */}
                        <Route path="/quiz" element={<Quiz />} />
                        <Route path="/exams/:examSlug/:sectionSlug/:testSlug" element={<Quiz />} />

                        {/* Solutions console — full-screen review */}
                        <Route path="/results/:resultId/solutions" element={<Solutions />} />

                        {/* Pages with Header */}
                        <Route element={<LayoutWithHeader />}>
                          <Route path="/" element={<Home />} />
                        <Route path="/exams" element={<ExamsHome />} />
                        <Route path="/offline-exams" element={<OfflineExams />} />
                        <Route path="/contribute" element={<Contribute />} />
                        <Route path="/exams/:examSlug" element={<ExamHub />} />
                        <Route path="/exams/:examSlug/formulas" element={<FormulaSheet />} />
                        <Route path="/exams/:examSlug/:sectionSlug" element={<ExamSection />} />
                        <Route path="/questions/:questionCode" element={<QuestionDetail />} />

                        <Route path="/recall" element={<Recall />} />
                        <Route path="/recall/index.html" element={<Navigate to="/recall" replace />} />

                        <Route path="/result" element={<Result />} />
                        <Route path="/results/:resultId" element={<Result />} />
                        <Route path="/share/result" element={<ShareResult />} />

                        {/* Legacy exam hub & auth routes redirect cleanly */}
                        <Route path="/cds" element={<Navigate to="/exams/cds" replace />} />
                        <Route path="/nda" element={<Navigate to="/exams/nda" replace />} />
                        <Route path="/afcat" element={<Navigate to="/exams/afcat" replace />} />
                        <Route path="/capf" element={<Navigate to="/exams/capf" replace />} />
                        <Route path="/login" element={<Navigate to="/profile" replace />} />
                        <Route path="/forgot-password" element={<Navigate to="/profile" replace />} />
                        <Route path="/update-password" element={<Navigate to="/profile" replace />} />

                        <Route path="/about" element={<About />} />
                        <Route path="/privacy-policy" element={<PrivacyPolicy />} />
                        <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
                        <Route path="/terms-of-service" element={<TermsOfService />} />
                        <Route path="/terms" element={<Navigate to="/terms-of-service" replace />} />
                        <Route path="/contact" element={<Contact />} />
                        <Route path="/faq" element={<FAQ />} />
                        <Route path="/support" element={<Support />} />

                        <Route
                          path="/dashboard"
                          element={
                            <ProtectedRoute>
                              <Dashboard />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/profile"
                          element={
                            <ProtectedRoute>
                              <Profile />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/bookmarks"
                          element={<Navigate to="/mistakes?tab=bookmarks" replace />}
                        />
                        <Route
                          path="/mistakes"
                          element={
                            <ProtectedRoute>
                              <Mistakes />
                            </ProtectedRoute>
                          }
                        />
                        <Route
                          path="/goals"
                          element={
                            <ProtectedRoute>
                              <Goals />
                            </ProtectedRoute>
                          }
                        />
                        <Route path="/notifications" element={<Navigate to="/dashboard" replace />} />

                        <Route path="/feedback" element={<Feedback />} />
                        <Route path="*" element={<NotFound />} />
                      </Route>
                      </Routes>
                      </Suspense>
                    </ExamProvider>
                  </AttemptHistoryProvider>
                </StreakProvider>
              </AuthProvider>
            </BrowserRouter>
          </ErrorBoundary>
          <Analytics />
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
