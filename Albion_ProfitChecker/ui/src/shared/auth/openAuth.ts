// The sign-in code is large (Supabase, 43 KB on the wire) and only for those who have an account in this
// browser: a page asks for it here, and a guest gets a stand-in that says so.
import type { AuthService, AuthServiceConfig } from "./authService";

/** Whether this browser holds a sign-in, or comes back from one: only then the sign-in code is needed. */
export function mayBeSignedIn(): boolean {
  try {
    return Object.keys(localStorage).some((key) => /^sb-.+-auth-token/.test(key)) || /[#&?](access_token|code|error_description)=/.test(location.hash + location.search);
  } catch {
    return false;
  }
}

const nobody = async () => null;
const GUEST = {
  client: null,
  getSession: nobody,
  getCurrentUser: nobody,
  getUserProfile: nobody,
  isAuthenticated: async () => false,
  signOut: async () => undefined,
  updateUserMetadata: async () => undefined
} as unknown as AuthService;

/** Hands the page its sign-in service, at once for a guest. Returns the clean-up for an effect. */
export function openAuth(use: (service: AuthService) => void, config: AuthServiceConfig | null = envConfig()): (() => void) | undefined {
  if (!config) return undefined;
  if (!mayBeSignedIn()) {
    use(GUEST);
    return undefined;
  }
  let here = true;
  import("./authService")
    .then(({ createAuthService }) => here && use(createAuthService(config)))
    // offline or an old page after a release: the tool still opens, as a guest
    .catch(() => here && use(GUEST));
  return () => {
    here = false;
  };
}

function envConfig(): AuthServiceConfig | null {
  const cfg = window.env;
  return cfg?.SUPABASE_URL && cfg?.SUPABASE_ANON_KEY ? { supabaseUrl: cfg.SUPABASE_URL, supabaseAnonKey: cfg.SUPABASE_ANON_KEY } : null;
}
