// Sandbox id helpers without server-only imports (also used by the middleware).
export const SANDBOX_COOKIE = "c2s_sandbox";
const VALID = /^[a-z0-9]{16,40}$/;

export const newSandboxId = () => crypto.randomUUID().replace(/-/g, "");
export const isSandboxId = (v: string | undefined | null): v is string => !!v && VALID.test(v);
