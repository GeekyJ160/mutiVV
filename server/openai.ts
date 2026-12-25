// OpenAI chat-completions call (server-side only; the key never reaches the
// browser). Plain fetch instead of the `openai` SDK: one endpoint, no extra
// dependency to keep updated, and the request/response shapes are stable.
//
// The abort deadline covers the WHOLE exchange — headers and body. Clearing
// the timer when fetch() resolves (headers arrived) would let a stalled
// response.json()/text() hang past the deadline instead of falling back to
// the honest offline/timeout state.

export class AiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export interface CallOpenAiOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  jsonSchema?: object;
  fetchImpl?: typeof fetch;
}

export const OPENAI_TIMEOUT_MS = 30_000;

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

export async function callOpenAi(
  messages: ChatMessage[],
  { apiKey, model, timeoutMs = OPENAI_TIMEOUT_MS, jsonSchema, fetchImpl = fetch }: CallOpenAiOptions
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const timeoutError = () =>
    new AiError(504, 'ai_timeout', `OpenAI did not respond within ${timeoutMs / 1000}s. Try again.`);
  try {
    let response: globalThis.Response;
    try {
      response = await fetchImpl('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          ...(jsonSchema
            ? {
                response_format: {
                  type: 'json_schema',
                  json_schema: { name: 'network_diagnosis', strict: true, schema: jsonSchema },
                },
              }
            : {}),
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (isAbortError(err)) throw timeoutError();
      throw new AiError(502, 'ai_unreachable', 'Could not reach the OpenAI API. Check the server connection and try again.');
    }

    if (!response.ok) {
      // Read the error body for the status mapping only; never echo it raw —
      // it can contain account details. Status-based messages stay honest.
      // The deadline still applies while draining it: a stalled error body
      // is a timeout, not a hang.
      try {
        await response.text();
      } catch (err) {
        if (isAbortError(err)) throw timeoutError();
        // Any other drain failure still maps by status below.
      }
      if (response.status === 401 || response.status === 403) {
        throw new AiError(502, 'ai_key_rejected', 'OpenAI rejected the API key. Verify OPENAI_API_KEY in the server .env file.');
      }
      if (response.status === 429) {
        throw new AiError(429, 'ai_rate_limited', 'OpenAI rate limit or quota reached. Wait a moment or check your OpenAI billing/usage limits.');
      }
      if (response.status === 404) {
        throw new AiError(502, 'ai_model_not_found', `OpenAI model "${model}" was not found for this key. Set OPENAI_MODEL in .env to a model your account can use.`);
      }
      throw new AiError(502, 'ai_upstream_error', `OpenAI request failed (HTTP ${response.status}). Try again.`);
    }

    let data: {
      choices?: Array<{ message?: { content?: string | null; refusal?: string | null } }>;
    };
    try {
      data = (await response.json()) as typeof data;
    } catch (err) {
      if (isAbortError(err)) throw timeoutError();
      throw err;
    }
    const message = data.choices?.[0]?.message;
    if (message?.refusal) {
      throw new AiError(502, 'ai_refusal', 'The model declined to answer this request.');
    }
    const text = message?.content?.trim();
    if (!text) {
      throw new AiError(502, 'ai_empty', 'OpenAI returned an empty reply. Please try again.');
    }
    return text;
  } finally {
    // Cleared only after the body has been fully consumed (or the call has
    // failed), so the deadline spans headers + body.
    clearTimeout(timer);
  }
}
