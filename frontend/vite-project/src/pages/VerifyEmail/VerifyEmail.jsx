import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import AuthFlowShell, {
  StatusMessage,
} from "../../components/AuthFlow/AuthFlowShell";
import ResendVerification from "../../components/AuthFlow/ResendVerification";
import authStyles from "../Auth/Auth.module.css";
import flow from "../../components/AuthFlow/AuthFlow.module.css";
import { authService } from "../../services/auth/auth.service";
import {
  hasTokenParam,
  readTokenFromSearch,
} from "../../services/auth/urlToken";

export default function VerifyEmail() {
  const location = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => readTokenFromSearch(location.search));
  const [hadTokenParam] = useState(() => hasTokenParam(location.search));
  const [result, setResult] = useState(() => ({
    state: token ? "verifying" : "missing",
  }));
  const started = useRef(false);

  const attempt = useCallback(() => {
    authService
      .verifyEmail(token)
      .then(() => setResult({ state: "success" }))
      .catch((error) => setResult({ state: "failed", message: error.message }));
  }, [token]);

  useEffect(() => {
    if (hadTokenParam)
      navigate({ pathname: location.pathname }, { replace: true });
  }, [hadTokenParam, location.pathname, navigate]);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    attempt();
  }, [token, attempt]);

  const signIn = (
    <Link to="/auth" className={flow.footerLink}>
      Back to sign in
    </Link>
  );

  if (result.state === "verifying")
    return (
      <AuthFlowShell
        status="busy"
        title="Verifying your email"
        subtitle="This only takes a moment."
      >
        <StatusMessage kind="info">Checking your link...</StatusMessage>
      </AuthFlowShell>
    );
  if (result.state === "success")
    return (
      <AuthFlowShell
        status="ok"
        title="Email verified"
        subtitle="Thank you. Your account is ready to use."
      >
        <StatusMessage kind="success">
          Your email address has been verified.
        </StatusMessage>
        <div className={flow.actions}>
          <Link
            to="/auth"
            className={`${authStyles.auth__button} ${authStyles["auth__button--primary"]} ${flow.linkButton}`}
          >
            Continue to sign in
          </Link>
        </div>
      </AuthFlowShell>
    );

  const missing = result.state === "missing";
  return (
    <AuthFlowShell
      status="bad"
      title={
        missing
          ? "Verification link incomplete"
          : "We could not verify your email"
      }
      subtitle={
        missing
          ? "This address is missing the verification code from your email."
          : undefined
      }
      footer={signIn}
    >
      <StatusMessage kind="error">
        {missing
          ? "Open the link in your email again, or ask for a new one below."
          : result.message}
      </StatusMessage>
      <ResendVerification askForEmail title="Need a new link?" />
    </AuthFlowShell>
  );
}
