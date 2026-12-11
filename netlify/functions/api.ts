import 'dotenv/config';
import serverless from 'serverless-http';
import { createBrokerApp } from '../../src/server/app.ts';

let cachedHandlerPromise: Promise<serverless.Handler> | null = null;

async function getServerlessHandler(): Promise<serverless.Handler> {
  if (!cachedHandlerPromise) {
    cachedHandlerPromise = createBrokerApp({ serverless: true }).then(({ app }) =>
      serverless(app, {
        binary: ['image/*', 'application/pdf', 'application/octet-stream'],
      })
    );
  }
  return cachedHandlerPromise;
}

export const handler = async (
  event: Record<string, unknown>,
  context: { callbackWaitsForEmptyEventLoop?: boolean }
) => {
  if (context && typeof context === 'object') {
    context.callbackWaitsForEmptyEventLoop = false;
  }
  const wrapped = await getServerlessHandler();
  return wrapped(event, context);
};
