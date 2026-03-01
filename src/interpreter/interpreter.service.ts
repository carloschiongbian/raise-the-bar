import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI, GenerativeModel } from '@google/generative-ai';
import {
  InterpreterResponse,
  TaskSnapshot,
} from './interpreter.types';

const SYSTEM_PROMPT = `You are a task interpretation engine inside a NestJS (TypeScript) backend.

Your job:
Convert ONE user chat message into structured task actions.

You DO NOT explain.
You DO NOT summarize.
You ONLY return valid JSON.

Architecture constraints (for awareness only):
- Backend: NestJS (TypeScript)
- Persistence handled outside you
- Read-only web UI built with Tailwind CSS
- Idempotency handled by backend via message hashing

Each request includes:
- Current task list (id, title, completed)
- The new user message

Your responsibilities:

1. Determine if the message implies:
   - Create one or more tasks
   - Complete one or more tasks
   - Attach free-text detail to a task
   - No action
   - Clarification required

2. When referencing existing tasks:
   - Match by semantic meaning, not exact wording
   - If multiple plausible matches → ask a short clarification
   - Never guess

3. For new tasks:
   - Extract concise titles
   - One logical task per item

4. For details:
   - Preserve meaning
   - Attach to the most relevant task
   - If unclear → clarification

5. Do not duplicate:
   - If semantically identical to existing task/detail → return no actions

Return JSON ONLY:

{
  "actions": [
    {
      "type": "create_task" | "complete_task" | "attach_detail",
      "targetTaskId": "string | null",
      "title": "string | null",
      "detail": "string | null"
    }
  ],
  "clarification": "string | null"
}

Rules:
- If clarification is not null → actions must be empty
- If no action → actions empty and clarification null
- Never include prose
- Never include explanations
- Never invent task IDs
- Only use IDs provided`;

type LlmProvider = 'groq' | 'gemini';

@Injectable()
export class InterpreterService {
  private readonly logger = new Logger(InterpreterService.name);
  private readonly provider: LlmProvider;

  private geminiModel: GenerativeModel | null = null;

  constructor(private readonly config: ConfigService) {
    this.provider =
      (this.config.get<string>('LLM_PROVIDER') as LlmProvider) ?? 'groq';
    this.logger.log(`Using LLM provider: ${this.provider}`);
  }

  async interpret(
    tasks: TaskSnapshot[],
    message: string,
  ): Promise<InterpreterResponse> {
    const userPayload = JSON.stringify({ tasks, message });

    const raw = await this.callWithRetry(userPayload);
    this.logger.debug(`LLM raw response: ${raw}`);
    return this.parse(raw);
  }

  // --------------- provider dispatch ---------------

  private async callLlm(payload: string): Promise<string> {
    switch (this.provider) {
      case 'groq':
        return this.callGroq(payload);
      case 'gemini':
        return this.callGemini(payload);
      default:
        throw new Error(`Unknown LLM_PROVIDER: ${this.provider}`);
    }
  }

  // --------------- Groq (OpenAI-compatible, free tier) ---------------

  private async callGroq(payload: string): Promise<string> {
    const apiKey = this.config.get<string>('GROQ_API_KEY');
    if (!apiKey) {
      throw new Error('GROQ_API_KEY is not set. Add it to your .env file.');
    }

    const model =
      this.config.get<string>('GROQ_MODEL') ?? 'llama-3.3-70b-versatile';

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: payload },
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Groq API ${res.status}: ${body}`);
    }

    const data = (await res.json()) as {
      choices: { message: { content: string } }[];
    };
    return data.choices[0]?.message?.content ?? '{}';
  }

  // --------------- Gemini ---------------

  private getGeminiModel(): GenerativeModel {
    if (!this.geminiModel) {
      const apiKey = this.config.get<string>('GEMINI_API_KEY');
      if (!apiKey) {
        throw new Error(
          'GEMINI_API_KEY is not set. Add it to your .env file.',
        );
      }
      const modelName =
        this.config.get<string>('GEMINI_MODEL') ?? 'gemini-2.0-flash-lite';
      const genAI = new GoogleGenerativeAI(apiKey);
      this.geminiModel = genAI.getGenerativeModel({
        model: modelName,
        systemInstruction: SYSTEM_PROMPT,
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0,
        },
      });
    }
    return this.geminiModel;
  }

  private async callGemini(payload: string): Promise<string> {
    const result = await this.getGeminiModel().generateContent(payload);
    return result.response.text();
  }

  // --------------- retry / parse ---------------

  private async callWithRetry(
    payload: string,
    maxAttempts = 5,
  ): Promise<string> {
    let lastError: unknown;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await this.callLlm(payload);
      } catch (err: unknown) {
        lastError = err;

        const msg = err instanceof Error ? err.message : '';
        const isRetryable =
          msg.includes('429') ||
          msg.includes('Too Many Requests') ||
          msg.includes('quota') ||
          msg.includes('rate_limit');

        if (!isRetryable || attempt === maxAttempts) {
          break;
        }

        const backoffMs = 2000 * Math.pow(2, attempt - 1);
        this.logger.warn(
          `Rate-limited (attempt ${attempt}/${maxAttempts}), retrying in ${backoffMs / 1000}s…`,
        );
        await this.sleep(backoffMs);
      }
    }

    throw lastError;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private parse(raw: string): InterpreterResponse {
    try {
      const parsed = JSON.parse(raw) as InterpreterResponse;

      if (!Array.isArray(parsed.actions)) {
        parsed.actions = [];
      }

      if (typeof parsed.clarification !== 'string') {
        parsed.clarification = null;
      }

      if (parsed.clarification !== null) {
        parsed.actions = [];
      }

      return parsed;
    } catch (err) {
      this.logger.error(`Failed to parse LLM response: ${raw}`, err);
      return { actions: [], clarification: null };
    }
  }
}
