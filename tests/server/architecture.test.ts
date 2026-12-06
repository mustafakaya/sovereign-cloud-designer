// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'node:http';
import { createArchitectureServer } from '../../server/app';
import { callArchitectureModel, modelMessages, readModelConfig, type ModelConfig } from '../../server/model';
import { architectureFixture, architectureRequestFixture, architectureResponseFixture } from '../fixtures/architecture';

const config: ModelConfig = { provider: 'azure', endpoint: 'https://approved.openai.azure.com', model: 'architecture', key: 'server-only-key' };
const token = 'a'.repeat(64);
const servers: Server[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No test port.');
  return `http://127.0.0.1:${address.port}/api/architect`;
}
const authorized = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const response = (proposal = architectureFixture(), finish = 'stop') => new Response(JSON.stringify({ choices: [{ finish_reason: finish, message: { content: JSON.stringify(proposal) } }] }), { headers: { 'content-type': 'application/json' } });

describe('architecture model boundary', () => {
  it('keeps secrets in request headers, asks for broad source-grounded architecture and validates output', async () => {
    const mock = vi.fn<typeof fetch>().mockResolvedValue(response());
    const result = await callArchitectureModel(config, architectureRequestFixture(), new AbortController().signal, mock);
    const [url, options] = mock.mock.calls[0];
    expect(String(url)).toContain('/openai/deployments/architecture/chat/completions');
    expect(options?.headers).toMatchObject({ 'api-key': 'server-only-key' });
    expect(String(options?.body)).not.toContain('server-only-key');
    expect(modelMessages(architectureRequestFixture())[0].content).toContain('Do not force Azure');
    expect(result.proposal.useCases[0].kind).toBe('Application');
    const invalid = architectureFixture(); invalid.components[0].sourceIds = ['fabricated'];
    await expect(callArchitectureModel(config, architectureRequestFixture(), new AbortController().signal, vi.fn<typeof fetch>().mockResolvedValue(response(invalid)))).rejects.toThrow('unknown source');
    await expect(callArchitectureModel(config, architectureRequestFixture(), new AbortController().signal, vi.fn<typeof fetch>().mockResolvedValue(response(architectureFixture(), 'length')))).rejects.toThrow('incomplete');
  });
  it('supports OpenAI-compatible endpoints and rejects unsafe or incomplete server configuration', async () => {
    expect(readModelConfig({})).toBeNull();
    expect(() => readModelConfig({ ARCHITECT_ENDPOINT: 'https://example.com' })).toThrow('together');
    expect(() => readModelConfig({ ARCHITECT_PROVIDER: 'azure', ARCHITECT_ENDPOINT: 'http://example.com', ARCHITECT_MODEL: 'm', ARCHITECT_MODEL_KEY: 'k' })).toThrow('HTTPS');
    const mock = vi.fn<typeof fetch>().mockResolvedValue(response());
    await callArchitectureModel({ ...config, provider: 'openai', endpoint: 'https://approved.example/v1' }, architectureRequestFixture(), new AbortController().signal, mock);
    expect(mock.mock.calls[0][0]).toBe('https://approved.example/v1/chat/completions');
    expect(mock.mock.calls[0][1]?.headers).toMatchObject({ Authorization: 'Bearer server-only-key' });
    expect(() => createArchitectureServer({ token: 'short', origins: [], model: null })).toThrow('32 characters');
  });
  it('passes refinement instructions and original documents without overwriting the previous proposal', async () => {
    const request = architectureRequestFixture(); request.previousProposal = architectureFixture(); request.instructions = 'Use a queued ERP integration.';
    const refined = architectureFixture(); refined.connections[0].name = 'Queue order requests';
    const mock = vi.fn<typeof fetch>().mockResolvedValue(response(refined));
    const result = await callArchitectureModel(config, request, new AbortController().signal, mock);
    expect(String(mock.mock.calls[0][1]?.body)).toContain('Use a queued ERP integration.');
    expect(result.proposal.connections[0].name).toBe('Queue order requests');
    expect(request.previousProposal.connections[0].name).toBe('Retrieve orders');
  });
});

describe('authenticated architecture HTTP API', () => {
  it('requires authentication and approved origins before reading documents; never exposes model credentials', async () => {
    const generate = vi.fn().mockResolvedValue(architectureResponseFixture());
    const base = await listen(createArchitectureServer({ token, origins: ['http://approved.test'], model: config }, generate));
    expect((await fetch(`${base}/status`)).status).toBe(401);
    expect((await fetch(`${base}/status`, { headers: { ...authorized, Origin: 'https://evil.test' } })).status).toBe(403);
    const status = await fetch(`${base}/status`, { headers: authorized });
    expect(status.headers.get('cache-control')).toBe('no-store');
    expect(await status.text()).not.toContain('server-only-key');
    const valid = await fetch(`${base}/generate`, { method: 'POST', headers: authorized, body: JSON.stringify(architectureRequestFixture()) });
    expect(valid.status).toBe(200);
    expect((await valid.json()).proposal.project.name).toBe('Harbor Customer Portal');
    expect(generate).toHaveBeenCalledOnce();
  });
  it('reports unconfigured providers and invalid or oversized input without calling a model', async () => {
    const missing = await listen(createArchitectureServer({ token, origins: [], model: null }));
    expect((await fetch(`${missing}/generate`, { method: 'POST', headers: authorized, body: '{}' })).status).toBe(503);
    const generate = vi.fn();
    const base = await listen(createArchitectureServer({ token, origins: [], model: config }, generate));
    expect((await fetch(`${base}/generate`, { method: 'POST', headers: authorized, body: '{}' })).status).toBe(400);
    expect((await fetch(`${base}/generate`, { method: 'POST', headers: authorized, body: JSON.stringify({ text: 'x'.repeat(2 * 1024 ** 2) }) })).status).toBe(413);
    const changed = architectureRequestFixture(); changed.target.destination = 'https://different.example';
    expect((await fetch(`${base}/generate`, { method: 'POST', headers: authorized, body: JSON.stringify(changed) })).status).toBe(409);
    expect(generate).not.toHaveBeenCalled();
  });
  it('enforces single-flight generation and propagates cancellation to the provider', async () => {
    let started: (() => void) | undefined;
    const begun = new Promise<void>((resolve) => { started = resolve; });
    let wasAborted = false;
    const base = await listen(createArchitectureServer({ token, origins: [], model: config }, (_request, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => { wasAborted = true; reject(new Error('cancelled')); }, { once: true });
      started!();
    })));
    const controller = new AbortController();
    const pending = fetch(`${base}/generate`, { method: 'POST', headers: authorized, body: JSON.stringify(architectureRequestFixture()), signal: controller.signal }).catch(() => undefined);
    await begun;
    expect((await fetch(`${base}/generate`, { method: 'POST', headers: authorized, body: JSON.stringify(architectureRequestFixture()) })).status).toBe(429);
    controller.abort(); await pending;
    await vi.waitFor(() => expect(wasAborted).toBe(true));
  });
});
