import { Link } from "react-router-dom";
import {
  CircleCheck,
  LoaderCircle,
  MessageSquare,
  TriangleAlert,
} from "lucide-react";
import flow from "./AuthFlow.module.css";

const ICONS = {
  busy: { Icon: LoaderCircle, className: flow["statusIcon--busy"], spin: true },
  ok: { Icon: CircleCheck, className: flow["statusIcon--ok"], spin: false },
  bad: { Icon: TriangleAlert, className: flow["statusIcon--bad"], spin: false },
};

export default function AuthFlowShell({
  title,
  subtitle,
  status = null,
  children,
  footer = null,
}) {
  const icon = status ? ICONS[status] : null;
  return (
    <main className={flow.flow}>
      <header className={flow.brandHeader}>
        <Link to="/" className={flow.brand}>
          <span className={flow.brandMark} aria-hidden>
            <MessageSquare size={24} />
          </span>
          <span className={flow.brandName}>Evangadi Forum</span>
        </Link>
        <p className={flow.brandTagline}>
          A community where Evangadi learners ask questions, share knowledge,
          and learn together.
        </p>
      </header>
      <div className={flow.card}>
        {icon && (
          <div className={`${flow.statusIcon} ${icon.className}`} aria-hidden>
            <icon.Icon
              size={24}
              className={icon.spin ? flow.spin : undefined}
            />
          </div>
        )}
        <h1 className={flow.title}>{title}</h1>
        {subtitle && <p className={flow.subtitle}>{subtitle}</p>}
        <div className={flow.body}>{children}</div>
        {footer && <p className={flow.footer}>{footer}</p>}
      </div>
    </main>
  );
}

export function StatusMessage({ kind = "info", children }) {
  if (!children) return null;
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={flow[`message--${kind}`]}
    >
      {children}
    </div>
  );
}
