// Typed RPC client for the API backend (/api on Vercel or Netlify).
type AnyArgs = Record<string, unknown>;
async function call(action: string, args: AnyArgs): Promise<unknown> {
  const res = await fetch("/api", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const data = (await res.json().catch(() => ({}))) as { result?: unknown; error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data.result;
}
type ApiFn = (args?: AnyArgs) => Promise<any>;
export interface Api {
  bootstrap: ApiFn; register: ApiFn; login: ApiFn; logout: ApiFn;
  getWorkspace: ApiFn; mutate: ApiFn; uploadImage: ApiFn; scanMenu: ApiFn; customerMenu: ApiFn;
  guestOrder: ApiFn; trackOrder: ApiFn; submitFeedback: ApiFn; bookDemo: ApiFn;
  getAdmin: ApiFn; seedDemo: ApiFn; changePassword: ApiFn; updateAccountName: ApiFn; waiterCall: ApiFn; verifyPassword: ApiFn; getLive: ApiFn;
}
export const api = new Proxy(
  {},
  { get: (_t, prop: string) => (args: AnyArgs = {}) => call(prop, args) },
) as Api;
