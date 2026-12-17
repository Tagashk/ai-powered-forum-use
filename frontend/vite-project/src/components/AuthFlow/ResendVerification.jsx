import { useId, useState } from "react";
import { authService } from "../../services/auth/auth.service";
import {
  normalizeEmailInput,
  validateEmail,
} from "../../services/auth/authPolicy";
import authStyles from "../../pages/Auth/Auth.module.css";
import flow from "./AuthFlow.module.css";
import { StatusMessage } from "./AuthFlowShell";

export default function ResendVerification({
  email = "",
  askForEmail = false,
  title = null,
}) {
  const inputId = useId();
  const [typed, setTyped] = useState(email);
  const [state, setState] = useState({ phase: "idle", message: "" });
  const [fieldError, setFieldError] = useState(null);
  const sending = state.phase === "sending";

  const send = async (event) => {
    event.preventDefault();
    const address = normalizeEmailInput(askForEmail ? typed : email);
    const problem = validateEmail(address);
    if (problem) {
      setFieldError(problem);
      return;
    }
    setFieldError(null);
    setState({ phase: "sending", message: "" });
    try {
      const { message } = await authService.resendVerification(address);
      setState({
        phase: "sent",
        message:
          message ||
          "If that address needs verifying, we have sent a new link.",
      });
    } catch (error) {
      setState({ phase: "error", message: error.message });
    }
  };

  return (
    <form className={flow.resend} onSubmit={send} noValidate>
      {title && <p className={flow.resendTitle}>{title}</p>}
      {askForEmail && (
        <div className={authStyles.auth__inputGroup}>
          <label htmlFor={inputId} className={authStyles.auth__label}>
            Email Address
          </label>
          <input
            id={inputId}
            type="email"
            autoComplete="email"
            placeholder="Enter your email address"
            className={`${authStyles.auth__input} ${flow.field}`}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setFieldError(null);
            }}
          />
          {fieldError && <p className={flow.fieldError}>{fieldError}</p>}
        </div>
      )}
      <button
        type="submit"
        className={`${authStyles.auth__button} ${flow["button--secondary"]}`}
        disabled={sending}
      >
        {sending ? "Sending..." : "Send a new verification link"}
      </button>
      <StatusMessage kind={state.phase === "error" ? "error" : "success"}>
        {state.phase === "sent" || state.phase === "error"
          ? state.message
          : null}
      </StatusMessage>
    </form>
  );
}
