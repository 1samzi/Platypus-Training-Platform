import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return value;
}

export const serverEnv = {
  get secretKey() {
    return required("SUPABASE_SECRET_KEY");
  },
  get appUrl() {
    return required("APP_URL").replace(/\/+$/, "");
  },
  get secureCookies() {
    return required("APP_URL").startsWith("https://");
  },
};
