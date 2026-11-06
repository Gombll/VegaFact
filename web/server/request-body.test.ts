import test from 'node:test';
import assert from 'node:assert/strict';
import { receivedRequest } from './db.ts';

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request('http://127.0.0.1:3000/api/commands', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:3000', ...headers }, body, duplex: 'half' } as RequestInit);

void test('the body is fully received before the company transaction, with headers intact', async () => {
  const received = await receivedRequest(post('{"action":"Venta"}'));
  assert.equal(await received.text(), '{"action":"Venta"}');
  assert.equal(received.headers.get('origin'), 'http://127.0.0.1:3000');
  const get = new Request('http://127.0.0.1:3000/api/state');
  assert.equal(await receivedRequest(get), get);
});

void test('a client that stops sending is cut off instead of holding the company lock', async () => {
  const stalled = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new TextEncoder().encode('{"action":')); } });
  await assert.rejects(receivedRequest(post(stalled), 50), /tardó demasiado/);
});

void test('oversized bodies are refused before and while reading', async () => {
  await assert.rejects(receivedRequest(post('{}', { 'content-length': '6000000' })), /demasiado grande/);
  const big = new ReadableStream<Uint8Array>({ start(controller) { for (let i = 0; i < 6; i++) controller.enqueue(new Uint8Array(1_000_000)); controller.close(); } });
  await assert.rejects(receivedRequest(post(big)), /demasiado grande/);
});
