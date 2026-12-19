import { Navigate, Route, Routes } from "react-router-dom";
import { appConfig } from "@/app/config";
import { GuestOnly, RequireAuth } from "@/app/auth";
import { AppShell } from "@/components/layout/AppShell";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { AnalyticsPage } from "@/features/analytics/AnalyticsPage";
import { WeaknessesPage } from "@/features/analytics/WeaknessesPage";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { RegisterPage } from "@/features/auth/RegisterPage";
import { ResetPasswordPage } from "@/features/auth/ResetPasswordPage";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { LearningStudioPage } from "@/features/learning/LearningStudioPage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { QuizzesPage } from "@/features/quizzes/QuizzesPage";
import { RevisionPage } from "@/features/revision/RevisionPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { TutorPage } from "@/features/tutor/TutorPage";
import {
  ConnectedAnalytics,
  ConnectedDashboard,
  ConnectedLearningStudio,
  ConnectedQuizzes,
  ConnectedRevision,
  ConnectedSettings,
  ConnectedTutor,
  ConnectedWeaknesses,
} from "@/features/connected/ConnectedPages";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AuthLayout />}>
        {/* Recovery redirects may carry an authenticated recovery session, so this route must not be GuestOnly. */}
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        </Route>
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={appConfig.isBackendConfigured ? <ConnectedDashboard /> : <DashboardPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/studio" element={appConfig.isBackendConfigured ? <ConnectedLearningStudio /> : <LearningStudioPage />} />
          <Route path="/tutor" element={appConfig.isBackendConfigured ? <ConnectedTutor /> : <TutorPage />} />
          <Route path="/quizzes" element={appConfig.isBackendConfigured ? <ConnectedQuizzes /> : <QuizzesPage />} />
          <Route path="/analytics" element={appConfig.isBackendConfigured ? <ConnectedAnalytics /> : <AnalyticsPage />} />
          <Route path="/weaknesses" element={appConfig.isBackendConfigured ? <ConnectedWeaknesses /> : <WeaknessesPage />} />
          <Route path="/revision" element={appConfig.isBackendConfigured ? <ConnectedRevision /> : <RevisionPage />} />
          <Route path="/settings" element={appConfig.isBackendConfigured ? <ConnectedSettings /> : <SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
