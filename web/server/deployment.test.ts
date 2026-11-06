import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appOrigin, assertAppRequest, clientAddress, sameOrigin } from './deployment.ts';

const request = (url: string, headers: Record<string, string> = {}) => new Request(url, { method: 'POST', headers });
const withEnv = (env: Record<string, string | undefined>, run: () => void) => {
  const saved = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k];
  try { run(); } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
};

void test('local mode serves only loopback addresses', () => {
  withEnv({ VEGA_DEPLOYMENT: undefined, NEXT_PUBLIC_VEGA_LOCAL: '1' }, () => {
    assert.doesNotThrow(() => assertAppRequest(request('http://127.0.0.1:3000/api/local-auth')));
    assert.throws(() => assertAppRequest(request('http://192.168.1.20:3000/api/local-auth')), /Acceso local/);
    // Another port of the same computer is another program: neither served nor used in links.
    assert.throws(() => assertAppRequest(request('http://localhost:9999/api/password-reset')), /Acceso local/);
    assert.equal(appOrigin(request('http://localhost:9999/x')), 'http://localhost:3000');
    assert.ok(!sameOrigin(request('http://localhost:9999/x', { origin: 'http://localhost:9999' })));
    assert.equal(appOrigin(request('http://rebound.example:3000/x')), 'http://127.0.0.1:3000');
    assert.equal(appOrigin(request('http://localhost:3000/x')), 'http://localhost:3000');
    assert.ok(sameOrigin(request('http://localhost:3000/x', { origin: 'http://localhost:3000' })));
    assert.equal(clientAddress(new Headers({ 'x-forwarded-for': '1.2.3.4' })), 'local');
  });
});

void test('local mode follows VEGA_LOCAL_PORT when the server runs on another port', () => {
  withEnv({ VEGA_DEPLOYMENT: undefined, NEXT_PUBLIC_VEGA_LOCAL: '1', VEGA_LOCAL_PORT: '3100' }, () => {
    assert.doesNotThrow(() => assertAppRequest(request('http://127.0.0.1:3100/api/local-auth')));
    assert.throws(() => assertAppRequest(request('http://127.0.0.1:3000/api/local-auth')), /Acceso local/);
    assert.equal(appOrigin(request('http://127.0.0.1:3100/x')), 'http://127.0.0.1:3100');
  });
});

void test('cloud mode trusts APP_ORIGIN, not the request URL', () => {
  withEnv({ VEGA_DEPLOYMENT: 'cloud', APP_ORIGIN: 'https://app.example.com', VEGA_TRUST_PROXY: '1' }, () => {
    // Behind the TLS proxy the app sees http://; the browser sends the https origin.
    const behindProxy = request('http://app.example.com/api/commands', { origin: 'https://app.example.com' });
    assert.ok(sameOrigin(behindProxy));
    assert.doesNotThrow(() => assertAppRequest(behindProxy, true));
    assert.equal(appOrigin(request('http://evil.example/x')), 'https://app.example.com');
    assert.throws(() => assertAppRequest(request('http://evil.example/api/local-auth')), /no autorizada/);
    assert.throws(() => assertAppRequest(request('http://app.example.com/x', { origin: 'https://evil.example' }), true), /Origen/);
    assert.ok(!sameOrigin(request('http://app.example.com/x', { origin: 'https://app.example.com', 'sec-fetch-site': 'cross-site' })));
    assert.equal(clientAddress(new Headers({ 'x-forwarded-for': '6.6.6.6, 203.0.113.4' })), '203.0.113.4');
  });
  withEnv({ VEGA_DEPLOYMENT: 'cloud', APP_ORIGIN: 'http://app.example.com' }, () => {
    assert.throws(() => appOrigin(request('http://app.example.com/x')), /https/);
  });
});
