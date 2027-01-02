import React, { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Routes, Route, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageTitle } from "@/components/common/PageTitle";
import { ErrorBoundary } from "@/components/common/ErrorBoundary";
import { AppLayout } from "@/components/layout/AppLayout";
import { PublicFooter } from "@/components/layout/PublicFooter";
import { PublicHeader } from "@/components/layout/PublicHeader";

// The public pages are written out as HTML when the site is built, so they are loaded at once too
import Landing from "./pages/Landing";
import Documentation from "./pages/Documentation";
import Faq from "./pages/Faq";
import Login from "./pages/Login";
import Pricing from "./pages/Pricing";
import Signup from "./pages/Signup";
import AuthCallback from "./pages/AuthCallback";
import NotFound from "./pages/NotFound";

// Lazy-loaded workspace & secondary routes to keep initial bundle lean
const Dashboard = lazy(() => import("./pages/Dashboard"));
const ContentLibrary = lazy(() => import("./pages/ContentLibrary"));
const AskBrain = lazy(() => import("./pages/AskBrain"));
const BrainMap = lazy(() => import("./pages/BrainMap"));
const UploadPage = lazy(() => import("./pages/UploadPage"));
const Settings = lazy(() => import("./pages/Settings"));
const Distill = lazy(() => import("./pages/Distill"));
const Viewer = lazy(() => import("./pages/Viewer"));
const Review = lazy(() => import("./pages/Review"));
const Notebooks = lazy(() => import("./pages/Notebooks"));
const NotebookEditor = lazy(() => import("./pages/NotebookEditor"));
const SharedNotebook = lazy(() => import("./pages/SharedNotebook"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const RouteFallback = () => (
  <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-muted-foreground">
    <Loader2 className="h-4 w-4 animate-spin text-primary" />
    Loading view...
  </div>
);

const ProtectedPage = ({ children }: { children: React.ReactNode }) => {
  const { pathname } = useLocation();
  return (
    <ProtectedRoute>
      <AppLayout>
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<RouteFallback />}>{children}</Suspense>
        </ErrorBoundary>
      </AppLayout>
    </ProtectedRoute>
  );
};

/** Help that anyone can read: inside the app for people who are signed in, on its own page for everyone else. */
const OpenPage = ({ children }: { children: React.ReactNode }) => {
  const { isAuthenticated, isLoading } = useAuth();
  if (isAuthenticated || isLoading) return <ProtectedPage>{children}</ProtectedPage>;
  return (
    <div className="min-h-screen">
      <PublicHeader />
      <main className="mx-auto w-full max-w-6xl px-5 pb-24 pt-10 sm:px-8 sm:pt-14">{children}</main>
      <PublicFooter />
    </div>
  );
};

const App = ({ Router = BrowserRouter }: { Router?: React.ComponentType<{ children: React.ReactNode }> }) => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider delayDuration={200}>
          <Sonner position="bottom-right" closeButton />
          <Router>
            <PageTitle />
            <Routes>
              {/* Public routes */}
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Login />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/auth/callback" element={<AuthCallback />} />
              <Route path="/pricing" element={<Pricing />} />
              <Route path="/faq" element={<OpenPage><Faq /></OpenPage>} />
              <Route path="/docs" element={<OpenPage><Documentation /></OpenPage>} />

              <Route
                path="/n/:token"
                element={
                  <Suspense fallback={<RouteFallback />}>
                    <SharedNotebook />
                  </Suspense>
                }
              />

              {/* Authenticated workspace routes */}
              <Route
                path="/view/:id"
                element={
                  <ProtectedRoute>
                    <Suspense fallback={<RouteFallback />}>
                      <Viewer />
                    </Suspense>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/library/:id"
                element={
                  <ProtectedPage>
                    <Distill />
                  </ProtectedPage>
                }
              />
              <Route
                path="/review"
                element={
                  <ProtectedPage>
                    <Review />
                  </ProtectedPage>
                }
              />
              <Route
                path="/notebooks"
                element={
                  <ProtectedPage>
                    <Notebooks />
                  </ProtectedPage>
                }
              />
              <Route
                path="/notebooks/:id"
                element={
                  <ProtectedPage>
                    <NotebookEditor />
                  </ProtectedPage>
                }
              />
              <Route
                path="/dashboard"
                element={
                  <ProtectedPage>
                    <Dashboard />
                  </ProtectedPage>
                }
              />
              <Route
                path="/library"
                element={
                  <ProtectedPage>
                    <ContentLibrary />
                  </ProtectedPage>
                }
              />
              <Route
                path="/ask"
                element={
                  <ProtectedPage>
                    <AskBrain />
                  </ProtectedPage>
                }
              />
              <Route
                path="/graph"
                element={
                  <ProtectedPage>
                    <BrainMap />
                  </ProtectedPage>
                }
              />
              <Route
                path="/upload"
                element={
                  <ProtectedPage>
                    <UploadPage />
                  </ProtectedPage>
                }
              />
              <Route
                path="/profile"
                element={<Navigate to="/settings" replace />}
              />
              <Route
                path="/settings"
                element={
                  <ProtectedPage>
                    <Settings />
                  </ProtectedPage>
                }
              />

              {/* Catch-all */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Router>
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
