import {
  handleGenerateProposal,
  handleRefineSection,
  type GenerateProposalBody,
  type RefineSectionBody,
} from '../shared/proposalApi';

interface WorkerEnv {
  GEMINI_API_KEY?: string;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/generate-proposal') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: { Allow: 'POST, OPTIONS' } });
      }
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method not allowed.' }, { status: 405 });
      }

      let body: Partial<GenerateProposalBody>;
      try {
        body = (await request.json()) as Partial<GenerateProposalBody>;
      } catch {
        return Response.json(
          { error: 'Bad request: invalid JSON payload.' },
          { status: 400 }
        );
      }

      const result = await handleGenerateProposal(env.GEMINI_API_KEY, body);
      return Response.json(result.data, { status: result.status });
    }

    if (url.pathname === '/api/refine-section') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: { Allow: 'POST, OPTIONS' } });
      }
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method not allowed.' }, { status: 405 });
      }

      let body: Partial<RefineSectionBody>;
      try {
        body = (await request.json()) as Partial<RefineSectionBody>;
      } catch {
        return Response.json(
          { error: 'Bad request: invalid JSON payload.' },
          { status: 400 }
        );
      }

      const result = await handleRefineSection(env.GEMINI_API_KEY, body);
      return Response.json(result.data, { status: result.status });
    }

    return env.ASSETS.fetch(request);
  },
};
