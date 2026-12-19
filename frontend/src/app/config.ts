import { z } from "zod";

const envSchema = z.object({
  VITE_APP_NAME: z.string().default("SkillForge AI"),
  VITE_API_BASE_URL: z.string().default("http://localhost:8000/api/v1"),
  VITE_SUPABASE_URL: z.string().optional().default(""),
  VITE_SUPABASE_ANON_KEY: z.string().optional().default(""),
});

const parsed = envSchema.safeParse(import.meta.env);

export const appConfig = parsed.success
  ? {
      ...parsed.data,
      // Remote mode needs the Supabase project URL and public anon key.
      isAuthConfigured: Boolean(parsed.data.VITE_SUPABASE_URL && parsed.data.VITE_SUPABASE_ANON_KEY),
      isBackendConfigured: Boolean(parsed.data.VITE_SUPABASE_URL && parsed.data.VITE_SUPABASE_ANON_KEY),
    }
  : {
      VITE_APP_NAME: "SkillForge AI",
      VITE_API_BASE_URL: "http://localhost:8000/api/v1",
      VITE_SUPABASE_URL: "",
      VITE_SUPABASE_ANON_KEY: "",
      isAuthConfigured: false,
      isBackendConfigured: false,
    };
