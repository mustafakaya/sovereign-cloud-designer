import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { AI_INPUT_CHARACTERS, validateArchitectureRequest, type ArchitectureRequest, type ArchitectureResponse } from '../src/ai/architecture';
import { callArchitectureModel, type ModelConfig } from './model';

export interface ServerConfig {
  token: string;
  origins: string[];
  model: ModelConfig | null;
}
type Generate = (request: ArchitectureRequest, signal: AbortSignal) => Promise<ArchitectureResponse>;
const BODY_BYTES = 2 * 1024 ** 2;
const TIMEOUT = 150_000;

class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

function reply(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage) {
  if (!request.headers['content-type']?.startsWith('application/json')) throw new RequestError(415, 'Use application/json.');
  if (Number(request.headers['content-length'] ?? 0) > BODY_BYTES) throw new RequestError(413, 'Architecture requests are limited to 2 MiB.');
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > BODY_BYTES) throw new RequestError(413, 'Architecture requests are limited to 2 MiB.');
    chunks.push(Buffer.from(chunk));
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; }
  catch { throw new RequestError(400, 'Invalid JSON request.'); }
}

export function createArchitectureServer(config: ServerConfig, generate?: Generate) {
  if (config.token.length < 32) throw new Error('ARCHITECT_API_TOKEN must contain at least 32 characters. Generate a random secret; do not put it in frontend configuration.');
  let active = false;
  let windowStart = Date.now();
  let requests = 0;
  const server = createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (origin && !config.origins.includes(origin)) { reply(response, 403, { error: 'Origin is not allowed.' }); return; }
    if (origin) {
      response.setHeader('Access-Control-Allow-Origin', origin);
      response.setHeader('Vary', 'Origin');
    }
    if (request.method === 'OPTIONS') {
      response.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      reply(response, 204, null); return;
    }
    const authorization = request.headers.authorization ?? '';
    const supplied = Buffer.from(authorization);
    const expected = Buffer.from(`Bearer ${config.token}`);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      reply(response, 401, { error: 'Enter the backend access token. Model credentials must remain on the server.' }); return;
    }
    const path = request.url?.split('?')[0];
    if (request.method === 'GET' && path === '/api/architect/status') {
      reply(response, 200, {
        configured: !!config.model, provider: config.model?.provider ?? 'Not configured', model: config.model?.model ?? '',
        destination: config.model ? new URL(config.model.endpoint).origin : '', inputCharacters: AI_INPUT_CHARACTERS,
      }); return;
    }
    if (request.method !== 'POST' || path !== '/api/architect/generate') { reply(response, 404, { error: 'Architecture endpoint not found.' }); return; }
    if (!config.model) { reply(response, 503, { error: 'No model is configured. Configure the approved model endpoint and credentials on the backend; local keyword rules are not AI generation.' }); return; }
    if (active) { reply(response, 429, { error: 'Another architecture request is running. Wait for it to finish or cancel it.' }); return; }
    if (Date.now() - windowStart >= 3600_000) { windowStart = Date.now(); requests = 0; }
    if (requests >= 20) { reply(response, 429, { error: 'Backend limit of 20 generation requests per hour reached.' }); return; }
    active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT);
    const cancel = () => { if (!response.writableEnded) controller.abort(); };
    response.on('close', cancel);
    try {
      let payload: ArchitectureRequest;
      try { payload = validateArchitectureRequest(await readJson(request)); }
      catch (error) {
        if (error instanceof RequestError) throw error;
        throw new RequestError(400, error instanceof Error && !('issues' in error) ? error.message : 'Invalid architecture input. Check document bounds, sources and previous proposal.');
      }
      if (payload.target.provider !== config.model.provider || payload.target.model !== config.model.model || payload.target.destination !== new URL(config.model.endpoint).origin)
        throw new RequestError(409, 'Model configuration changed. Check the connection and authorize the displayed model destination again.');
      requests++;
      const result = await (generate ? generate(payload, controller.signal) : callArchitectureModel(config.model, payload, controller.signal));
      if (!controller.signal.aborted) reply(response, 200, result);
    } catch (error) {
      if (response.destroyed) return;
      const status = controller.signal.aborted ? 504 : error instanceof RequestError ? error.status : 502;
      // Do not log prompts, credentials, source text or upstream response bodies.
      if (status >= 500) console.error(`Architecture generation failed (HTTP ${status}).`);
      reply(response, status, { error: controller.signal.aborted
        ? 'Architecture generation timed out or was cancelled. No proposal was applied.'
        : error instanceof RequestError ? error.message
        : 'Model generation failed or returned an invalid architecture. Check server configuration, model availability and request size; no proposal was applied.' });
    } finally {
      clearTimeout(timer);
      response.off('close', cancel);
      active = false;
    }
  });
  server.requestTimeout = TIMEOUT + 10_000;
  server.headersTimeout = 15_000;
  return server;
}
