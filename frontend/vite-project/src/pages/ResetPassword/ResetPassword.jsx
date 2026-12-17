import { useEffect, useId, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import AuthFlowShell, {
  StatusMessage,
} from "../../components/AuthFlow/AuthFlowShell";
import authStyles from "../Auth/Auth.module.css";
import flow from "../../components/AuthFlow/AuthFlow.module.css";
import { authService } from "../../services/auth/auth.service";
import { validateResetForm } from "../../services/auth/authPolicy";
import {
  hasTokenParam,
  readTokenFromSearch,
} from "../../services/auth/urlToken";
import { useAuth } from "../../contexts/use-auth.js";

export default function ResetPassword() {
  const location = useLocation();
  const navigate = useNavigate();
  const { clearSession } = useAuth();
  const passwordId = useId();
  const confirmId = useId();
  const [token] = useState(() => readTokenFromSearch(location.search));
  const [hadTokenParam] = useState(() => hasTokenParam(location.search));
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [problem, setProblem] = useState(null);
  const [submitError, setSubmitError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (hadTokenParam)
      navigate({ pathname: location.pathname }, { replace: true });
  }, [hadTokenParam, location.pathname, navigate]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitError(null);
    const found = validateResetForm({ password, confirm });
    if (found) {
      setProblem(found);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await authService.resetPassword({ token, password });
      clearSession();
      setPassword("");
      setConfirm("");
      setDone(true);
    } catch (error) {
      setSubmitError(error.message);
    } finally {
      setSaving(false);
    }
  };

  if (done)
    return (
      <AuthFlowShell
        status="ok"
        title="Password updated"
        subtitle="You can now sign in with your new password."
      >
        <StatusMessage kind="success">
          Your password has been changed.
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

  if (!token)
    return (
      <AuthFlowShell
        status="bad"
        title="Reset link incomplete"
        subtitle="This address is missing the reset code from your email."
        footer={
          <Link to="/auth" className={flow.footerLink}>
            Back to sign in
          </Link>
        }
      >
        <StatusMessage kind="error">
          Open the link in your email again, or request a new one.
        </StatusMessage>
        <Link
          to="/forgot-password"
          className={`${authStyles.auth__button} ${authStyles["auth__button--primary"]} ${flow.linkButton}`}
        >
          Request a new reset link
        </Link>
      </AuthFlowShell>
    );

  const fieldFor = (name) => (problem?.field === name ? problem.message : null);
  return (
    <AuthFlowShell
      title="Choose a new password"
      subtitle="Use at least 8 characters."
      footer={
        <Link to="/forgot-password" className={flow.footerLink}>
          Request a new reset link
        </Link>
      }
    >
      <form
        className={authStyles.auth__form}
        onSubmit={handleSubmit}
        noValidate
      >
        <div className={authStyles.auth__inputGroup}>
          <label htmlFor={passwordId} className={authStyles.auth__label}>
            New Password
          </label>
          <div className={authStyles.auth__passwordWrap}>
            <input
              id={passwordId}
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              placeholder="••••••••"
              className={`${authStyles.auth__input} ${authStyles.auth__inputPassword} ${flow.field}`}
              value={password}
              onChange={(event) => {
                setPassword(event.target.value);
                setProblem(null);
              }}
            />
            <button
              type="button"
              className={authStyles.auth__passwordToggle}
              onClick={() => setShowPassword((value) => !value)}
              aria-label="Show or hide passwords"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {fieldFor("password") && (
            <p className={flow.fieldError}>{fieldFor("password")}</p>
          )}
        </div>
        <div className={authStyles.auth__inputGroup}>
          <label htmlFor={confirmId} className={authStyles.auth__label}>
            Confirm New Password
          </label>
          <input
            id={confirmId}
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="••••••••"
            className={`${authStyles.auth__input} ${flow.field}`}
            value={confirm}
            onChange={(event) => {
              setConfirm(event.target.value);
              setProblem(null);
            }}
          />
          {fieldFor("confirm") && (
            <p className={flow.fieldError}>{fieldFor("confirm")}</p>
          )}
        </div>
        <StatusMessage kind="error">{submitError}</StatusMessage>
        <button
          type="submit"
          className={`${authStyles.auth__button} ${authStyles["auth__button--primary"]}`}
          disabled={saving}
        >
          {saving ? "Saving..." : "Reset password"}
          {!saving && <ArrowRight size={16} />}
        </button>
      </form>
    </AuthFlowShell>
  );
}
