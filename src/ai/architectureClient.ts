import {
  architectureResponseSchema, architectureStatusSchema, validateArchitectureProposal, validateArchitectureRequest,
  type ArchitectureRequest,
} from './architecture';

export const architectureApi = (import.meta.env.VITE_ARCHITECT_API_URL || '/api/architect').replace(/\/$/, '');
const headers = (token: string) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

function endpoint(path: string) {
  const url = new URL(`${architectureApi}/${path}`, window.location.href);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)))
    throw new Error('Use HTTPS for the architecture backend, except for a local loopback development server. Never include credentials in its URL.');
  return url.href;
}

async function responseJson(response: Response) {
  if (!(response.headers.get('content-type') ?? '').includes('application/json'))
    throw new Error('Architecture backend is unavailable. Start the API server or configure VITE_ARCHITECT_API_URL; static hosting alone cannot run AI generation.');
  const result: unknown = await response.json();
  if (!response.ok) {
    const message = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string' ? result.error : `Architecture request failed (${response.status}).`;
    throw new Error(message);
  }
  return result;
}

export async function getArchitectureStatus(token: string, signal: AbortSignal) {
  const response = await fetch(endpoint('status'), { headers: headers(token), signal, credentials: 'omit', cache: 'no-store' });
  return architectureStatusSchema.parse(await responseJson(response));
}

export async function generateArchitecture(request: ArchitectureRequest, token: string, signal: AbortSignal) {
  const validated = validateArchitectureRequest(request);
  const response = await fetch(endpoint('generate'), {
    method: 'POST', headers: headers(token), body: JSON.stringify(validated), signal, credentials: 'omit', cache: 'no-store',
  });
  const result = architectureResponseSchema.parse(await responseJson(response));
  return { ...result, proposal: validateArchitectureProposal(result.proposal, validated.documents) };
}
