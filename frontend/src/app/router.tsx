import { Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { AnalyticsPage } from "@/features/analytics/AnalyticsPage";
import { WeaknessesPage } from "@/features/analytics/WeaknessesPage";
import { ForgotPasswordPage } from "@/features/auth/ForgotPasswordPage";
import { LoginPage } from "@/features/auth/LoginPage";
import { RegisterPage } from "@/features/auth/RegisterPage";
import { DashboardPage } from "@/features/dashboard/DashboardPage";
import { LearningStudioPage } from "@/features/learning/LearningStudioPage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { QuizzesPage } from "@/features/quizzes/QuizzesPage";
import { RevisionPage } from "@/features/revision/RevisionPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { TutorPage } from "@/features/tutor/TutorPage";

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      <Route element={<AppShell />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/studio" element={<LearningStudioPage />} />
        <Route path="/tutor" element={<TutorPage />} />
        <Route path="/quizzes" element={<QuizzesPage />} />
        <Route path="/analytics" element={<AnalyticsPage />} />
        <Route path="/weaknesses" element={<WeaknessesPage />} />
        <Route path="/revision" element={<RevisionPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
