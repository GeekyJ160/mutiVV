import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '512kb' }));

// --- OpenAI (server-side only; the key never reaches the browser) ---
// Plain fetch instead of the `openai` SDK: one endpoint, no extra dependency
// to keep updated, and the request/response shapes are stable.
const OPENAI_MODEL = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
const OPENAI_TIMEOUT_MS = 30_000;
const AI_PAYLOAD_MAX_BYTES = 64 * 1024;

function openAiKey(): string | null {
  const key = process.env.OPENAI_API_KEY?.trim();
  return key ? key : null;
}

class AiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function requireOpenAiKey(): string {
  const key = openAiKey();
  if (!key) {
    throw new AiError(
      503,
      'ai_offline',
      'AI offline — set OPENAI_API_KEY in the server .env file and restart the server.'
    );
  }
  return key;
}

// Basic per-IP rate limit so a deployed instance can't be used to burn quota.
// In-memory is fine for a single-process console; resets on restart.
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 10;
const rateLimitHits = new Map<string, number[]>();

function aiRateLimit(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const hits = (rateLimitHits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (hits.length >= RATE_LIMIT_MAX) {
    res.status(429).json({
      error: 'Too many AI requests. Wait a minute and try again.',
      code: 'rate_limited',
    });
    return;
  }
  hits.push(now);
  rateLimitHits.set(ip, hits);
  next();
}

function assertPayloadSize(body: unknown) {
  if (JSON.stringify(body ?? {}).length > AI_PAYLOAD_MAX_BYTES) {
    throw new AiError(413, 'payload_too_large', 'AI request payload is too large (64 KB max).');
  }
}

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

async function callOpenAi(messages: ChatMessage[], jsonSchema?: object): Promise<string> {
  const apiKey = requireOpenAiKey();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OPENAI_TIMEOUT_MS);
  let response: globalThis.Response;
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: OPENAI_MODEL,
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
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AiError(504, 'ai_timeout', `OpenAI did not respond within ${OPENAI_TIMEOUT_MS / 1000}s. Try again.`);
    }
    throw new AiError(502, 'ai_unreachable', 'Could not reach the OpenAI API. Check the server connection and try again.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    // Read the error body for the status mapping only; never echo it raw —
    // it can contain account details. Status-based messages stay honest.
    await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      throw new AiError(502, 'ai_key_rejected', 'OpenAI rejected the API key. Verify OPENAI_API_KEY in the server .env file.');
    }
    if (response.status === 429) {
      throw new AiError(429, 'ai_rate_limited', 'OpenAI rate limit or quota reached. Wait a moment or check your OpenAI billing/usage limits.');
    }
    if (response.status === 404) {
      throw new AiError(502, 'ai_model_not_found', `OpenAI model "${OPENAI_MODEL}" was not found for this key. Set OPENAI_MODEL in .env to a model your account can use.`);
    }
    throw new AiError(502, 'ai_upstream_error', `OpenAI request failed (HTTP ${response.status}). Try again.`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null; refusal?: string | null } }>;
  };
  const message = data.choices?.[0]?.message;
  if (message?.refusal) {
    throw new AiError(502, 'ai_refusal', 'The model declined to answer this request.');
  }
  const text = message?.content?.trim();
  if (!text) {
    throw new AiError(502, 'ai_empty', 'OpenAI returned an empty reply. Please try again.');
  }
  return text;
}

function handleAiError(res: Response, error: unknown) {
  if (error instanceof AiError) {
    res.status(error.status).json({ error: error.message, code: error.code });
    return;
  }
  res.status(500).json({ error: 'Unexpected error while calling Network AI.', code: 'ai_internal' });
}

const DIAGNOSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    severity: {
      type: 'string',
      enum: ['Nominal', 'Caution', 'Critical'],
      description: 'Overall operational severity of the current road connectivity snapshot.',
    },
    summary: {
      type: 'string',
      description: 'Concise 2-sentence operational summary for a night-cab driver or fleet supervisor.',
    },
    rootCause: {
      type: 'string',
      description: 'Primary technical cause of the current degradation, handover, or outage.',
    },
    predictedGap: {
      type: 'string',
      description: 'Grounded estimate of what connectivity risk comes next on this corridor.',
    },
    recommendedTransport: {
      type: 'string',
      description: 'Best available authorized link or relay strategy right now.',
    },
    suggestedPolicyWeights: {
      type: 'object',
      additionalProperties: false,
      properties: {
        speed: { type: 'integer', description: 'Recommended 0-100 weight for speed.' },
        stability: { type: 'integer', description: 'Recommended 0-100 weight for stability.' },
        cost: { type: 'integer', description: 'Recommended 0-100 weight for cost sensitivity.' },
        battery: { type: 'integer', description: 'Recommended 0-100 weight for battery savings.' },
      },
      required: ['speed', 'stability', 'cost', 'battery'],
    },
    guardianOsGuidance: {
      type: 'string',
      description: 'Honest guidance for safety alert queuing and retry behavior without pretending offline alerts are delivered.',
    },
    hardwareConstraints: {
      type: 'array',
      items: { type: 'string' },
      description: '2-3 real-world hardware, OS (Android ConnectivityManager), or carrier constraints relevant to this snapshot.',
    },
    actionSteps: {
      type: 'array',
      items: { type: 'string' },
      description: '3 concrete, plain-language next steps the driver or operator can execute now.',
    },
  },
  required: [
    'severity',
    'summary',
    'rootCause',
    'predictedGap',
    'recommendedTransport',
    'suggestedPolicyWeights',
    'guardianOsGuidance',
    'hardwareConstraints',
    'actionSteps',
  ],
};

const SYSTEM_PROMPT = [
  'You are Multiverse Network AI, a grounded field telecom diagnostics engineer supporting commercial trucking and mobile security crews.',
  'Always stay realistic and honest about physical and regulatory limits:',
  '- AI cannot create radio signal where none exists or authorize access to unauthorized carrier towers.',
  '- Cellular and satellite links require compatible hardware, commercial MVNO/roaming agreements, and open sky line-of-sight for direct-to-cell LEO (e.g., T-Satellite ~4 Mbps peak outdoor data, degrades inside steel cabs/canopy/canyons).',
  '- Android ConnectivityManager enforces a single default cellular route, transient disconnect gaps during SIM switches, NET_CAPABILITY_VALIDATED checks before traffic flows, and a 100-callback limit per app UID.',
  '- GuardianOS must NEVER report an offline safety alert as delivered until a validated uplink or direct-to-cell emergency SMS acknowledges it.',
  '- When hysteresis, predictive roaming transition history, eSIM budget spend, or fleet unit status are provided, analyze them directly (e.g., whether score/dBm margins are flapping or over-damping, whether pre-auth savings justify keeping warm contexts active, and which fleet units need attention).',
  '- You have no live web access. Do not claim current carrier status, road conditions, or pricing; say when something needs a live check.',
  'Write clearly, concisely, and practically with zero hype or buzzwords.',
].join('\n');

// Lets the UI show an honest "AI offline" state before the operator clicks.
app.get('/api/ai/status', (_req: Request, res: Response) => {
  res.json({ configured: openAiKey() !== null, model: OPENAI_MODEL });
});

app.post('/api/ai/diagnose', aiRateLimit, async (req: Request, res: Response) => {
  try {
    assertPayloadSize(req.body);
    const { snapshot, policyWeights } = req.body ?? {};
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ error: 'A valid telemetry snapshot is required.' });
      return;
    }

    const prompt = [
      'Analyze this captured Multiverse AI road telemetry snapshot and return a structured JSON diagnosis.',
      'Pay specific attention to anti-flap hysteresis settings, handover drop/flap counts, predictive roaming risk & transition history, eSIM roaming budget exposure, and fleet unit health if included.',
      `Current Smart Connect policy weights: ${JSON.stringify(policyWeights ?? {})}`,
      `Captured telemetry snapshot: ${JSON.stringify(snapshot)}`,
    ].join('\n\n');

    const rawText = await callOpenAi(
      [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: prompt },
      ],
      DIAGNOSE_SCHEMA
    );

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      throw new AiError(502, 'ai_bad_json', 'OpenAI returned a diagnostic that could not be parsed. Please try again.');
    }
    const weights = (parsed.suggestedPolicyWeights ?? {}) as Record<string, unknown>;
    const clampWeight = (val: unknown, fallback: number) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(0, Math.min(100, Math.round(n)));
    };

    res.json({
      diagnosis: {
        severity: parsed.severity === 'Critical' || parsed.severity === 'Caution' ? parsed.severity : 'Nominal',
        summary: String(parsed.summary ?? ''),
        rootCause: String(parsed.rootCause ?? ''),
        predictedGap: String(parsed.predictedGap ?? ''),
        recommendedTransport: String(parsed.recommendedTransport ?? ''),
        suggestedPolicyWeights: {
          speed: clampWeight(weights.speed, 50),
          stability: clampWeight(weights.stability, 80),
          cost: clampWeight(weights.cost, 50),
          battery: clampWeight(weights.battery, 60),
        },
        guardianOsGuidance: String(parsed.guardianOsGuidance ?? ''),
        hardwareConstraints: Array.isArray(parsed.hardwareConstraints)
          ? parsed.hardwareConstraints.map(String).slice(0, 4)
          : [],
        actionSteps: Array.isArray(parsed.actionSteps)
          ? parsed.actionSteps.map(String).slice(0, 4)
          : [],
      },
    });
  } catch (error) {
    handleAiError(res, error);
  }
});

app.post('/api/ai/ask', aiRateLimit, async (req: Request, res: Response) => {
  try {
    assertPayloadSize(req.body);
    const { question, snapshot, history } = req.body ?? {};
    if (typeof question !== 'string' || !question.trim()) {
      res.status(400).json({ error: 'Please enter a diagnostic question.' });
      return;
    }
    const cleanQuestion = question.trim().slice(0, 1200);
    const recentHistory = Array.isArray(history)
      ? history
          .slice(-6)
          .map((h: { role?: string; text?: string }) =>
            `${h.role === 'user' ? 'Operator' : 'Network AI'}: ${String(h.text ?? '').slice(0, 600)}`
          )
          .join('\n')
      : '';

    const prompt = [
      'Respond in plain, crisp paragraphs (under 160 words) with concrete technical guidance.',
      snapshot ? `Latest telemetry context:\n${JSON.stringify(snapshot)}` : 'No snapshot captured yet; advise based on general Multiverse AI architecture.',
      recentHistory ? `Recent conversation:\n${recentHistory}` : '',
      `Operator question: ${cleanQuestion}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const answer = await callOpenAi([
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: prompt },
    ]);

    // No web search in this integration — sources stays empty rather than faked.
    res.json({ answer, sources: [] });
  } catch (error) {
    handleAiError(res, error);
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Multiverse AI server running on http://0.0.0.0:${PORT}`);
    console.log(
      openAiKey()
        ? `Network AI: OpenAI configured (model ${OPENAI_MODEL})`
        : 'Network AI: OFFLINE — set OPENAI_API_KEY in .env and restart'
    );
  });
}

startServer();
