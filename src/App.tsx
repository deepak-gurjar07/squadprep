import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes, Outlet } from "react-router-dom";
import { ThemeProvider } from "@/context/ThemeContext";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/context/AuthContext";
import { StreakProvider } from "@/context/StreakProvider";
import { AttemptHistoryProvider } from "@/context/AttemptHistoryProvider";
import { ExamProvider } from "@/context/ExamContext";
import Header from "@/components/Header";
import OfflineBanner from "@/components/OfflineBanner";
import ProtectedRoute from "@/components/ProtectedRoute";
import ScrollToTop from "@/components/ScrollToTop";
import Home from "./pages/Home";

import Quiz from "./pages/Quiz";
import Result from "./pages/Result";
import Solutions from "./pages/Solutions";
import Dashboard from "./pages/Dashboard";
import Profile from "./pages/Profile";
import Bookmarks from "./pages/Bookmarks";
import Mistakes from "./pages/Mistakes";
import Goals from "./pages/Goals";
import NotFound from "./pages/NotFound";
import About from "./pages/About";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import Contact from "./pages/Contact";
import Feedback from "./pages/Feedback";
import FAQ from "./pages/FAQ";
import Support from "./pages/Support";
import ExamsHome from "./pages/ExamsHome";
import Recall from "./pages/Recall";
import OfflineExams from "./pages/OfflineExams";
import Contribute from "./pages/Contribute";
import ExamHub from "./pages/ExamHub";
import FormulaSheet from "./pages/FormulaSheet";
import ExamSection from "./pages/ExamSection";
import QuestionDetail from "./pages/QuestionDetail";
import ShareResult from "./pages/ShareResult";
import CurrentAffairs from "./pages/CurrentAffairs";
import CurrentAffairsWeek from "./pages/CurrentAffairsWeek";
import Footer from "@/components/Footer";
import { NotificationProvider } from "@/context/NotificationProvider";

const queryClient = new QueryClient();
const StaticPyqPractice = lazy(() => import("@/components/StaticPyqPractice"));

function LayoutWithHeader() {
  return (
    <NotificationProvider>
      <div className="flex min-h-screen min-w-0 max-w-full flex-col">
        <Header />
        <div className="h-14 shrink-0" aria-hidden="true" />
        <OfflineBanner />
        <main className="min-w-0 max-w-full flex-1">
          <Outlet />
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
        <Suspense fallback={<p className="p-8 text-center text-muted-foreground">Loading static PYQ practice…</p>}>
          <StaticPyqPractice />
        </Suspense>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <Sonner />
          <BrowserRouter>
            <AuthProvider>
              <StreakProvider>
                <AttemptHistoryProvider>
                  <ExamProvider>
                    <ScrollToTop />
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
                        <Route path="/current-affairs" element={<CurrentAffairs />} />
                        <Route path="/current-affairs/:weekSlug" element={<CurrentAffairsWeek />} />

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
                          element={
                            <ProtectedRoute>
                              <Bookmarks />
                            </ProtectedRoute>
                          }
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
                  </ExamProvider>
                </AttemptHistoryProvider>
              </StreakProvider>
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}
