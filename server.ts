import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleGenerateProposal,
  handleRefineSection,
  type GenerateProposalBody,
  type RefineSectionBody,
} from './shared/proposalApi.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.post('/api/generate-proposal', async (req: Request, res: Response) => {
    const result = await handleGenerateProposal(
      process.env.GEMINI_API_KEY,
      req.body as Partial<GenerateProposalBody>
    );
    res.status(result.status).json(result.data);
  });

  app.post('/api/refine-section', async (req: Request, res: Response) => {
    const result = await handleRefineSection(
      process.env.GEMINI_API_KEY,
      req.body as Partial<RefineSectionBody>
    );
    res.status(result.status).json(result.data);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
