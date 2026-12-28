import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Logo } from "@/components/common/Logo";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

/**
 * Handles OAuth redirects from the Express API:
 *   /auth/callback#token=...
 * Immediately reads the fragment, clears window.location.hash, stores the token,
 * fetches the user profile, and enters /dashboard.
 */
const AuthCallback: React.FC = () => {
  const navigate = useNavigate();
  const { acceptToken } = useAuth();
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    const hash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const params = new URLSearchParams(hash);
    const token = params.get("token");

    // Clear the token fragment from browser history immediately
    window.history.replaceState(null, "", window.location.pathname + window.location.search);

    if (!token) {
      navigate("/login?error=login_failed", { replace: true });
      return;
    }

    acceptToken(token)
      .then(() => {
        toast.success("Signed in successfully");
        navigate("/dashboard", { replace: true });
      })
      .catch(() => {
        navigate("/login?error=login_failed", { replace: true });
      });
  }, [acceptToken, navigate]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background bg-gradient-mesh p-6">
      <Logo />
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin text-primary" />
        Completing sign-in...
      </div>
    </div>
  );
};

export default AuthCallback;
