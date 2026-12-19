// Public setup instructions only. Never pass server configuration into the client.
export const aiCatalog = {
  groq: {
    name: "Groq", url: "https://console.groq.com/keys", vision: true,
    step: "Sign in, select Create API Key, give it a name like Go2GST and copy the key.",
  },
  gemini: {
    name: "Google Gemini", url: "https://aistudio.google.com/apikey", vision: true,
    step: "Sign in with Google, choose Create API key, select or create a project and copy the key.",
  },
  nvidia: {
    name: "NVIDIA Nemotron", url: "https://build.nvidia.com/settings/api-keys", vision: true,
    step: "Sign in to NVIDIA Build, choose Generate Key and copy the new API key.",
  },
  openrouter: {
    name: "OpenRouter", url: "https://openrouter.ai/settings/keys", vision: true,
    step: "Sign in, select Create Key, name it Go2GST, set a spending limit and copy the key.",
  },
  cerebras: {
    name: "Cerebras", url: "https://cloud.cerebras.ai/platform/api-keys", vision: false,
    step: "Sign in to Cerebras Cloud, choose Create API Key and copy the key. For text and digital PDFs only.",
  },
} as const;

export type Provider = keyof typeof aiCatalog;
export function isProvider(value: unknown): value is Provider {
  return typeof value === "string" && Object.hasOwn(aiCatalog, value);
}

export type AiSettings = {
  provider: Provider | null;
  allowFallback: boolean;
  available: Provider[];
  shared: Provider[];
  storageReady: boolean;
  enabled: boolean;
  used: number;
  limit: number;
};
