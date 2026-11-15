import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';

// Pages
import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { ForgotPassword } from './pages/auth/ForgotPassword';
import { ResetPassword } from './pages/auth/ResetPassword';
import { BrowseReports } from './pages/reports/BrowseReports';
import { ReportDetail } from './pages/reports/ReportDetail';
import { CreateReport } from './pages/reports/CreateReport';
import { EditReport } from './pages/reports/EditReport';
import { MyReports } from './pages/reports/MyReports';
import { PlaceholderProfile } from './pages/PlaceholderProfile';
import { PlaceholderNotifications } from './pages/PlaceholderNotifications';
import { NotFound } from './pages/NotFound';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 1000 * 30, // 30 seconds
    },
  },
});

export const App: React.FC = () => {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <AuthProvider>
            <ToastProvider>
              <BrowserRouter>
                <Routes>
                  {/* App shell layout */}
                  <Route element={<Layout />}>
                    <Route index element={<Navigate to="/reports" replace />} />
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
                      path="/profile"
                      element={
                        <ProtectedRoute>
                          <PlaceholderProfile />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/notifications"
                      element={
                        <ProtectedRoute>
                          <PlaceholderNotifications />
                        </ProtectedRoute>
                      }
                    />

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
  );
};
export default App;
