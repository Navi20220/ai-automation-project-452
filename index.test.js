import assert from 'node:assert/strict';
import test from 'node:test';
import { handler } from './index.js';

for (const method of ['GET', 'POST', 'OPTIONS']) {
  test(`responds with the HTTP method for ${method}`, async () => {
    const response = await handler({ httpMethod: method });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(response.body), { method });
  });
}
