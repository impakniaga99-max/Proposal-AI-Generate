import { handleGenerateProposal, type GenerateProposalBody } from '../../shared/proposalApi';

interface PagesContext {
  request: Request;
  env: {
    GEMINI_API_KEY?: string;
  };
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  let body: Partial<GenerateProposalBody>;
  try {
    body = (await context.request.json()) as Partial<GenerateProposalBody>;
  } catch {
    return Response.json(
      { error: 'Bad request: invalid JSON payload.' },
      { status: 400 }
    );
  }

  const result = await handleGenerateProposal(context.env.GEMINI_API_KEY, body);
  return Response.json(result.data, { status: result.status });
}

export async function onRequestOptions(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: 'POST, OPTIONS',
    },
  });
}
