// The server that runs the DealScreen workflows (the server/ folder of DealScreenAI, on Vercel). Set VITE_N8N_BASE_URL to use your own n8n or server (see .env.example).
const DEFAULT_N8N_BASE_URL = "https://dealscreenai-phi.vercel.app";
const configured = (import.meta.env?.["VITE_N8N_BASE_URL"] as string | undefined)?.trim();
export const N8N_BASE_URL = (configured || DEFAULT_N8N_BASE_URL).replace(/\/+$/, "");
export const webhook = (path: string) => `${N8N_BASE_URL}/webhook/${path}`;

/** What to tell the person when a webhook fails without a message of its own. */
export function serviceFailure(status: number, what: string): string {
  // n8n answers 404 when a workflow is switched off and 5xx when the workspace is down.
  if (status === 404 || status === 502 || status === 503 || status === 504) return `The ${what} service is offline right now. Your file is fine. Please try again later.`;
  if (status === 429) return `The ${what} service is busy. Please try again in a few minutes.`;
  return `The ${what} service couldn’t complete this request. Please try again.`;
}
