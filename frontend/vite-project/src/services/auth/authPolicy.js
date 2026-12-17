export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_BYTES = 72;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const normalizeEmailInput = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase();

export const validateEmail = (value) => {
  const email = normalizeEmailInput(value);
  if (!email) return "Email is required.";
  if (!EMAIL_PATTERN.test(email)) return "Please enter a valid email address.";
  return null;
};

export const validateResetForm = ({ password, confirm }) => {
  if (!password.trim()) {
    return { field: "password", message: "Password is required." };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      field: "password",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
    };
  }
  if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
    return {
      field: "password",
      message: `Password is too long. Use at most ${MAX_PASSWORD_BYTES} bytes.`,
    };
  }
  if (password !== confirm) {
    return { field: "confirm", message: "The two passwords do not match." };
  }
  return null;
};
