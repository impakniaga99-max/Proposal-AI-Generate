import { handleRefineSection, type RefineSectionBody } from '../../shared/proposalApi';

interface PagesContext {
  request: Request;
  env: {
    GEMINI_API_KEY?: string;
  };
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  let body: Partial<RefineSectionBody>;
  try {
    body = (await context.request.json()) as Partial<RefineSectionBody>;
  } catch {
    return Response.json(
      { error: 'Bad request: invalid JSON payload.' },
      { status: 400 }
    );
  }

  const result = await handleRefineSection(context.env.GEMINI_API_KEY, body);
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
