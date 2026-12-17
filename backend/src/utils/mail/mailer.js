const normalizeUrl = (value) => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
};

const escapeHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ],
  );

export const buildActionLink = (path, token) => {
  const base = normalizeUrl(
    process.env.FRONTEND_URL || "http://localhost:5173",
  );
  return `${base}${path}?token=${encodeURIComponent(token)}`;
};

export const sendActionEmail = async ({ to, subject, text, html }) => {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const fromEmail = process.env.MAIL_FROM_EMAIL?.trim();
  if (!apiKey || !fromEmail)
    return { delivered: false, reason: "not_configured" };

  try {
    const response = await fetch(
      process.env.BREVO_API_URL || "https://api.brevo.com/v3/smtp/email",
      {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "api-key": apiKey,
        },
        body: JSON.stringify({
          sender: {
            name: process.env.MAIL_FROM_NAME?.trim() || "Evangadi Forum",
            email: fromEmail,
          },
          to: [{ email: to }],
          subject,
          htmlContent: html,
          textContent: text,
        }),
      },
    );
    return response.ok
      ? { delivered: true }
      : { delivered: false, reason: "rejected" };
  } catch {
    return { delivered: false, reason: "network" };
  }
};

export const sendVerificationEmail = ({ to, firstName, token }) =>
  sendActionEmail({
    to,
    subject: "Verify your Evangadi Forum email",
    text: `Hi ${firstName}, verify your email: ${buildActionLink("/verify-email", token)}`,
    html: `<p>Hi ${escapeHtml(firstName)},</p><p><a href="${escapeHtml(buildActionLink("/verify-email", token))}">Verify your email</a></p>`,
  });

export const sendPasswordResetEmail = ({ to, firstName, token }) =>
  sendActionEmail({
    to,
    subject: "Reset your Evangadi Forum password",
    text: `Hi ${firstName}, reset your password: ${buildActionLink("/reset-password", token)}`,
    html: `<p>Hi ${escapeHtml(firstName)},</p><p><a href="${escapeHtml(buildActionLink("/reset-password", token))}">Reset your password</a></p>`,
  });
