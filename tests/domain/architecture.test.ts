import { describe, expect, it } from 'vitest';
import { AI_INPUT_CHARACTERS, architectureModelInput, validateArchitectureProposal, validateArchitectureRequest, uncoveredRequirements } from '../../src/ai/architecture';
import { architectureFixture, architectureRequestFixture, architectureResponseFixture } from '../fixtures/architecture';
import { proposalLayout } from '../../src/graph/proposal';
import { proposalPackage, proposalReport, proposalSvg } from '../../src/exports/proposal';
import { useImport } from '../../src/state/importStore';

describe('general-purpose architecture proposals', () => {
  it('accepts a source-grounded non-AI application and connected diagram without capacity numbers', () => {
    const request = validateArchitectureRequest(architectureRequestFixture());
    const proposal = validateArchitectureProposal(architectureFixture(), request.documents);
    expect(proposal.useCases[0]).toMatchObject({ kind: 'Application', aiDetails: null });
    expect(proposal.sizing.status).toBe('Not sized');
    expect(uncoveredRequirements(proposal)).toEqual([]);
    expect(proposalLayout(proposal).nodes).toHaveLength(2);
  });
  it('rejects fabricated citations, broken edges, duplicate identifiers and ungrounded facts', () => {
    const docs = architectureRequestFixture().documents;
    const citation = architectureFixture(); citation.requirements[0].sourceIds = ['invented'];
    expect(() => validateArchitectureProposal(citation, docs)).toThrow('unknown source');
    const broken = architectureFixture(); broken.connections[0].target = 'missing';
    expect(() => validateArchitectureProposal(broken, docs)).toThrow('invalid architecture connection');
    const duplicate = architectureFixture(); duplicate.connections[0].id = duplicate.components[0].id;
    expect(() => validateArchitectureProposal(duplicate, docs)).toThrow('duplicate');
    const fact = architectureFixture(); fact.constraints[0].sourceIds = [];
    expect(() => validateArchitectureProposal(fact, docs)).toThrow('facts must cite');
    const orphan = architectureFixture(); orphan.components.push({ ...orphan.components[0], id: 'C3' });
    expect(() => validateArchitectureProposal(orphan, docs)).toThrow('disconnected');
  });
  it('requires AI details only for AI use cases and tracks uncovered requirements', () => {
    const proposal = architectureFixture(); proposal.useCases[0].kind = 'AI';
    expect(() => validateArchitectureProposal(proposal, architectureRequestFixture().documents)).toThrow('AI use cases');
    proposal.useCases[0].aiDetails = { approach: 'Retrieval-assisted support', modelRequirements: 'Evaluate candidate models', dataAndRetrieval: 'Authorized product manuals', evaluation: 'Grounded answer test set', safeguards: 'Access control and escalation', capacityQuestions: ['What concurrency applies?'] };
    expect(validateArchitectureProposal(proposal, architectureRequestFixture().documents).useCases[0].aiDetails).not.toBeNull();
    proposal.requirements.push({ ...proposal.requirements[0], id: 'R3' });
    expect(uncoveredRequirements(proposal).map((r) => r.id)).toEqual(['R3']);
  });
  it('enforces input bounds without truncation and rejects changed provenance on refinement', () => {
    const request = architectureRequestFixture();
    const remaining = AI_INPUT_CHARACTERS - JSON.stringify(architectureModelInput(request)).length;
    request.documents[0].blocks[0].text += 'x'.repeat(remaining);
    expect(() => validateArchitectureRequest(request)).not.toThrow();
    request.documents[0].blocks[0].text += 'x';
    expect(() => validateArchitectureRequest(request)).toThrow('nothing is silently truncated');
    request.documents[0].blocks[0].text = 'x'.repeat(AI_INPUT_CHARACTERS);
    expect(() => validateArchitectureRequest(request)).toThrow('nothing is silently truncated');
    request.documents[0].blocks = [];
    expect(() => validateArchitectureRequest(request)).toThrow('No readable source');
    const refined = architectureRequestFixture(); refined.previousProposal = architectureFixture('unrelated:0');
    expect(() => validateArchitectureRequest(refined)).toThrow('unknown source');
    const duplicate = architectureRequestFixture(); duplicate.documents.push(structuredClone(duplicate.documents[0]));
    expect(() => validateArchitectureRequest(duplicate)).toThrow('Duplicate document');
  });
  it('exports actual graph connections, escapes markup and resets review when regenerated or replaced', () => {
    const result = architectureResponseFixture(); result.proposal.project.name = '<img src=x onerror=alert(1)>';
    expect(proposalSvg(result)).toContain('marker-end="url(#arrow)"');
    expect(proposalReport(result, architectureRequestFixture().documents, false)).not.toContain('<img src=x');
    expect(proposalReport(result, architectureRequestFixture().documents, false)).toContain('&lt;img');
    expect(proposalPackage(result, architectureRequestFixture().documents, false).kind).toBe('architecture-proposal');
    useImport.getState().load(architectureRequestFixture().documents, []);
    useImport.getState().setProposal(result); useImport.getState().setProposalReviewed(true);
    useImport.getState().setProposal(architectureResponseFixture());
    expect(useImport.getState().proposalReviewed).toBe(false);
    useImport.getState().setProposalVisible(true); useImport.getState().load([], []);
    expect(useImport.getState().proposal).toBeNull();
    expect(useImport.getState().proposalVisible).toBe(false);
    useImport.getState().clear();
  });
});
