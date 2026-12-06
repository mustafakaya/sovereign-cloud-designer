import { createArchitectureServer } from './app';
import { readModelConfig } from './model';

const port = Number(process.env.ARCHITECT_PORT ?? '8787');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('ARCHITECT_PORT must be a valid TCP port.');
const host = process.env.ARCHITECT_HOST ?? '127.0.0.1';
const origins = (process.env.ARCHITECT_ORIGINS ?? 'http://localhost:5173,http://localhost:4173').split(',').map((o) => new URL(o.trim()).origin);
const model = readModelConfig(process.env);
const server = createArchitectureServer({ token: process.env.ARCHITECT_API_TOKEN ?? '', origins, model });
server.on('error', (error) => { console.error(`Architecture server failed: ${error.message}`); process.exitCode = 1; });
server.listen(port, host, () => {
  console.log(`Architecture API listening on http://${host}:${port}. Model ${model ? 'configured' : 'NOT configured'}. Customer content is not logged or persisted by this server.`);
});
