const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

export const readTokenFromSearch = (search) => {
  const params = new URLSearchParams(typeof search === "string" ? search : "");
  const values = params.getAll("token");
  if (values.length !== 1) return null;
  const token = values[0].trim();
  return TOKEN_PATTERN.test(token) ? token : null;
};

export const hasTokenParam = (search) =>
  new URLSearchParams(typeof search === "string" ? search : "").has("token");
