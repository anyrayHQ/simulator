// audit.mjs against a gateway answering trace reads under the new savings name and the old one:
// the gateway renamed `estimatedTokensSaved` to `tokensRemoved` (ANY-3399).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const AUDIT = fileURLToPath(new URL('../audit.mjs', import.meta.url));

const audit = async (saved) => {
  const rows = [1, 2].map((i) => ({
    id: `t${i}`,
    timestamp: new Date().toISOString(),
    metadata: { clientTool: 'anyray-simulator-cc-observation_mask', promptTokens: 100, optimizationKinds: ['observation_mask'], ...saved },
  }));
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://localhost');
    const body = pathname === '/admin/v1/traces' ? { data: searchParams.get('page') === '1' ? rows : [] } : { observations: [] };
    res.setHeader('content-type', 'application/json').end(JSON.stringify(body));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const env = { ...process.env, ANYRAY_GATEWAY_URL: `http://127.0.0.1:${server.address().port}`, ANYRAY_ADMIN_KEY: 'aak_synthetic' };
    return (await promisify(execFile)(process.execPath, [AUDIT], { env })).stdout;
  } finally {
    server.close();
  }
};

for (const name of ['tokensRemoved', 'estimatedTokensSaved']) {
  test(`audit sums the tokens a gateway serves as ${name}`, async () => {
    assert.match(await audit({ [name]: 300 }), /saved: 600 tokens/);
  });
}

test('audit counts a gateway that serves both names once', async () => {
  assert.match(await audit({ tokensRemoved: 300, estimatedTokensSaved: 300 }), /saved: 600 tokens/);
});
