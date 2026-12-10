import express from 'express';
import path from 'node:path';
import dotenv from 'dotenv';
import { createBrokerApp } from './src/server/app.ts';
import { flushOtcMarketsToDisk } from './src/server/marketEngine.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const {
    app,
    stepMarketsOnly,
    settleTradesOnly,
    pollExternalOtc,
    pollRealForex,
    refreshFxAnchors,
  } = await createBrokerApp({ serverless: false });

  setInterval(() => {
    stepMarketsOnly();
  }, 240);
  setInterval(() => {
    void pollExternalOtc().catch(() => {});
  }, 1500);
  setInterval(() => {
    void pollRealForex().catch(() => {});
  }, 2000);
  setInterval(() => {
    void settleTradesOnly().catch(() => {});
  }, 1000);
  setInterval(() => {
    void refreshFxAnchors().catch(() => {});
  }, 5 * 60_000);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Option Trading server listening on http://localhost:${PORT}`);
  });

  const handleShutdown = () => {
    flushOtcMarketsToDisk();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', handleShutdown);
  process.once('SIGTERM', handleShutdown);
}

void startServer();
