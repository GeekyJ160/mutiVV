import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '512kb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY is not configured. Open Settings > Secrets to verify your API key.'
    ) as Error & { status?: number };
    err.status = 500;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function handleGeminiError(res: Response, error: unknown) {
  const errObj = error as { status?: number; message?: string; code?: number };
  const status = typeof errObj?.status === 'number' ? errObj.status : typeof errObj?.code === 'number' ? errObj.code : 500;
  const rawMessage = errObj?.message || 'Unexpected error while calling Gemini Network AI.';

  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    res.status(403).json({
      error: 'Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
    });
    return;
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({
      error: 'Gemini rate limit or quota reached. Wait a moment or check your API plan in Settings > Secrets.',
    });
    return;
  }
  res.status(status >= 400 && status < 600 ? status : 502).json({
    error: rawMessage,
  });
}

const DIAGNOSE_SCHEMA = {
  type: 'object',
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
  'Write clearly, concisely, and practically with zero hype or buzzwords.',
].join('\n');

app.post('/api/ai/diagnose', async (req: Request, res: Response) => {
  try {
    const { snapshot, policyWeights } = req.body ?? {};
    if (!snapshot || typeof snapshot !== 'object') {
      res.status(400).json({ error: 'A valid telemetry snapshot is required.' });
      return;
    }

    const ai = getGeminiClient();
    const prompt = [
      'Analyze this captured Multiverse AI road telemetry snapshot and return a structured JSON diagnosis.',
      'Pay specific attention to anti-flap hysteresis settings, handover drop/flap counts, predictive roaming risk & transition history, eSIM roaming budget exposure, and fleet unit health if included.',
      `Current Smart Connect policy weights: ${JSON.stringify(policyWeights ?? {})}`,
      `Captured telemetry snapshot: ${JSON.stringify(snapshot)}`,
    ].join('\n\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_PROMPT,
      input: prompt,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: DIAGNOSE_SCHEMA,
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Gemini returned an empty diagnostic payload. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText);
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
          speed: clampWeight(parsed.suggestedPolicyWeights?.speed, 50),
          stability: clampWeight(parsed.suggestedPolicyWeights?.stability, 80),
          cost: clampWeight(parsed.suggestedPolicyWeights?.cost, 50),
          battery: clampWeight(parsed.suggestedPolicyWeights?.battery, 60),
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
    handleGeminiError(res, error);
  }
});

app.post('/api/ai/ask', async (req: Request, res: Response) => {
  try {
    const { question, snapshot, history, useSearch } = req.body ?? {};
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

    const ai = getGeminiClient();
    const prompt = [
      'Respond in plain, crisp paragraphs (under 160 words) with concrete technical guidance.',
      snapshot ? `Latest telemetry context:\n${JSON.stringify(snapshot)}` : 'No snapshot captured yet; advise based on general Multiverse AI architecture.',
      recentHistory ? `Recent conversation:\n${recentHistory}` : '',
      `Operator question: ${cleanQuestion}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      system_instruction: SYSTEM_PROMPT,
      input: prompt,
      tools: useSearch ? [{ type: 'google_search' }] : undefined,
      store: false,
      generation_config: {
        thinking_level: 'low',
      },
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'Gemini returned an empty reply. Please try again.' });
      return;
    }

    const sourcesByUrl = new Map<string, { url: string; title?: string }>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !sourcesByUrl.has(ann.url)) {
                sourcesByUrl.set(ann.url, {
                  url: ann.url,
                  title: ann.title,
                });
              }
            }
          }
        }
      }
    }

    res.json({ answer, sources: Array.from(sourcesByUrl.values()).slice(0, 6) });
  } catch (error) {
    handleGeminiError(res, error);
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
  });
}

startServer();
