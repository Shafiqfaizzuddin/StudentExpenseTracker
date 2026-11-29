import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MAX_RECEIPT_BYTES, receiptScanHandler } from './src/server/receiptScan';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const port = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'student-expense-tracker',
      scannerModel: process.env.OLLAMA_VISION_MODEL?.trim() || 'qwen2.5vl:3b',
    });
  });

  app.post(
    '/api/receipts/scan',
    express.raw({ type: () => true, limit: MAX_RECEIPT_BYTES }),
    receiptScanHandler
  );

  app.use((error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path === '/api/receipts/scan' && error && typeof error === 'object' &&
        'type' in error && error.type === 'entity.too.large') {
      res.status(413).json({ error: 'Receipt image must be 8 MB or smaller.' });
      return;
    }
    next(error);
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Student Expense Tracker server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
