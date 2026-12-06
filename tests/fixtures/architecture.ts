import type { ArchitectureProposal, ArchitectureRequest, ArchitectureResponse } from '../../src/ai/architecture';

export function architectureFixture(sourceId = 'brief:0'): ArchitectureProposal {
  const refs = { sourceIds: [sourceId], requirementIds: ['R1', 'R2'] };
  return {
    version: 1,
    project: { name: 'Harbor Customer Portal', summary: 'Modernize customer self-service with private ERP integration.', objectives: ['Improve customer self-service'], scope: ['Portal and ERP integration'], sourceIds: [sourceId] },
    requirements: [
      { id: 'R1', text: 'Customers need a self-service order portal.', category: 'Application', priority: 'Must', sourceIds: [sourceId] },
      { id: 'R2', text: 'Integrate with the existing ERP over a private connection.', category: 'Connectivity', priority: 'Must', sourceIds: [sourceId] },
    ],
    useCases: [{
      id: 'U1', name: 'Customer order tracking', kind: 'Application', objective: 'Let customers view their orders.',
      actors: ['Customer'], inputs: ['Order identifier'], outputs: ['Order status'],
      workflow: ['Authenticate customer', 'Retrieve order through private ERP API', 'Display status'], aiDetails: null, ...refs,
    }],
    constraints: [{ id: 'K1', area: 'Connectivity', statement: 'ERP traffic uses private connectivity.', basis: 'Document', ...refs }],
    components: [
      { id: 'C1', name: 'Customer portal', type: 'Web application', responsibility: 'Authenticate customers and display orders.', deployment: 'Proposed managed application hosting; location requires review.', basis: 'Proposed', ...refs },
      { id: 'C2', name: 'ERP integration API', type: 'Integration', responsibility: 'Authorize and retrieve ERP order data.', deployment: 'Existing ERP network; confirm exact hosting.', basis: 'Proposed', ...refs },
    ],
    connections: [{ id: 'E1', source: 'C1', target: 'C2', name: 'Retrieve orders', protocol: 'Proposed HTTPS API', data: 'Authorized customer order status', security: 'Private route, TLS and service identity; confirm customer isolation.', basis: 'Proposed', ...refs }],
    decisions: [{ id: 'D1', title: 'Use an integration API', rationale: 'Isolate the ERP from direct browser access.', alternatives: ['Batch synchronization if real-time access is unavailable'], basis: 'Proposed', ...refs }],
    assumptions: [{ id: 'A1', statement: 'ERP exposes an order interface.', reason: 'Confirm integration feasibility.', ...refs }],
    questions: [{ id: 'Q1', question: 'What concurrency and response-time targets apply?', impact: 'Required before detailed capacity sizing.', ...refs }],
    phases: [{ name: 'Pilot', scope: 'Integrate a read-only order workflow.', exitCriteria: ['Verify authorization and ERP connectivity'], componentIds: ['C1', 'C2'] }],
    risks: [{ description: 'ERP API limitations', mitigation: 'Validate with the ERP owner.', sourceIds: [sourceId] }],
    sizing: { status: 'Not sized', explanation: 'No concurrency or capacity targets were provided.', requiredInputs: ['Concurrent users', 'Response-time target', 'ERP API limits'] },
  };
}

export function architectureRequestFixture(): ArchitectureRequest {
  const text = 'Harbor Customer Portal: customers need a self-service order portal integrated with the existing ERP over private connectivity.';
  return {
    documents: [{ id: 'brief', name: 'portal-rfp.txt', format: 'txt', bytes: text.length, digest: 'fixture', warnings: [], blocks: [{ id: 'brief:0', documentId: 'brief', text, locator: 'Line 1', section: '', kind: 'paragraph' }] }],
    instructions: '', previousProposal: null,
    target: { provider: 'azure', model: 'architecture', destination: 'https://approved.openai.azure.com' },
  };
}

export function architectureResponseFixture(): ArchitectureResponse {
  return { proposal: architectureFixture(), warnings: ['Conceptual / not sized / review required'], model: 'test-model', generatedAt: '2026-01-01T00:00:00.000Z' };
}
