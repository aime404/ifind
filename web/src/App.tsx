import React, { useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { MotionConfig } from 'framer-motion';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';

// Pages
import { Landing } from './pages/Landing';
import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { ForgotPassword } from './pages/auth/ForgotPassword';
import { ResetPassword } from './pages/auth/ResetPassword';
import { BrowseReports } from './pages/reports/BrowseReports';
import { ReportDetail } from './pages/reports/ReportDetail';
import { CreateReport } from './pages/reports/CreateReport';
import { EditReport } from './pages/reports/EditReport';
import { MyReports } from './pages/reports/MyReports';
import { MatchesList } from './pages/matches/MatchesList';
import { MatchDetail } from './pages/matches/MatchDetail';
import { Chat } from './pages/chat/Chat';
import { Notifications } from './pages/Notifications';
import { Profile } from './pages/profile/Profile';
import { NotFound } from './pages/NotFound';
import { AdminRoute } from './components/AdminRoute';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminOverview } from './pages/admin/AdminOverview';
import { AdminReports } from './pages/admin/AdminReports';
import { AdminMatches } from './pages/admin/AdminMatches';
import { AdminMatchDetail } from './pages/admin/AdminMatchDetail';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminAuditLogs } from './pages/admin/AdminAuditLogs';
import { AdminSystem } from './pages/admin/AdminSystem';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 1000 * 30, // 30 seconds
    },
  },
});

const HomeIndexRoute: React.FC = () => {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? <Navigate to="/reports" replace /> : <Landing />;
};

const AuthCacheSync: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const qc = useQueryClient();
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);

  useEffect(() => {
    const currentId = isAuthenticated ? (user?.id ?? null) : null;
    if (prevUserIdRef.current !== currentId) {
      qc.clear();
      prevUserIdRef.current = currentId;
    }
  }, [isAuthenticated, user?.id, qc]);

  return null;
};

export const App: React.FC = () => {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <ThemeProvider>
            <AuthProvider>
              <AuthCacheSync />
              <ToastProvider>
                <BrowserRouter>
                  <Routes>
                    {/* App shell layout */}
                    <Route element={<Layout />}>
                      <Route index element={<HomeIndexRoute />} />
                      <Route path="/reports" element={<BrowseReports />} />
                    <Route path="/reports/:id" element={<ReportDetail />} />

                    {/* Protected Routes */}
                    <Route
                      path="/reports/create"
                      element={
                        <ProtectedRoute>
                          <CreateReport />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/reports/:id/edit"
                      element={
                        <ProtectedRoute>
                          <EditReport />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/my-reports"
                      element={
                        <ProtectedRoute>
                          <MyReports />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/matches"
                      element={
                        <ProtectedRoute>
                          <MatchesList />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/matches/:id"
                      element={
                        <ProtectedRoute>
                          <MatchDetail />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/chat"
                      element={
                        <ProtectedRoute>
                          <Chat />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/chat/:conversationId"
                      element={
                        <ProtectedRoute>
                          <Chat />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/notifications"
                      element={
                        <ProtectedRoute>
                          <Notifications />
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

                    {/* Admin Routes */}
                    <Route
                      path="/admin"
                      element={
                        <AdminRoute>
                          <AdminLayout />
                        </AdminRoute>
                      }
                    >
                      <Route index element={<AdminOverview />} />
                      <Route path="reports" element={<AdminReports />} />
                      <Route path="matches" element={<AdminMatches />} />
                      <Route path="matches/:id" element={<AdminMatchDetail />} />
                      <Route path="users" element={<AdminUsers />} />
                      <Route path="audit-logs" element={<AdminAuditLogs />} />
                      <Route path="system" element={<AdminSystem />} />
                    </Route>

                    {/* Auth Routes */}
                    <Route path="/login" element={<Login />} />
                    <Route path="/register" element={<Register />} />
                    <Route path="/forgot-password" element={<ForgotPassword />} />
                    <Route path="/reset-password" element={<ResetPassword />} />

                    {/* 404 Catch-All */}
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </BrowserRouter>
            </ToastProvider>
          </AuthProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </ErrorBoundary>
    </MotionConfig>
  );
};
export default App;
