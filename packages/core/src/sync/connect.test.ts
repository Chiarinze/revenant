import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import {
  CONFIRM_REQUEST,
  createConnection,
  parseConfirmReply,
  type Connection,
  type SyncStatus,
  type SyncTransport,
  type TransportHandlers,
} from './connect.js';

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

function replyFor(doc: Y.Doc): string {
  return JSON.stringify({
    action: 'confirm',
    stateVector: toBase64(Y.encodeStateVector(doc)),
  });
}

class FakeTransport implements SyncTransport {
  handlers: TransportHandlers | null = null;
  sent: string[] = [];
  destroyed = false;
  connectCalls = 0;
  disconnectCalls = 0;
  connect(): void {
    this.connectCalls++;
  }
  disconnect(): void {
    this.disconnectCalls++;
  }
  destroy(): void {
    this.destroyed = true;
    this.handlers = null;
  }
  send(message: string): void {
    this.sent.push(message);
  }
  subscribe(handlers: TransportHandlers): () => void {
    this.handlers = handlers;
    return () => {
      this.handlers = null;
    };
  }
}

describe('parseConfirmReply', () => {
  it('parses a valid reply into a state vector', () => {
    const doc = new Y.Doc();
    doc.getMap('m').set('a', 1);
    const parsed = parseConfirmReply(replyFor(doc));
    expect(parsed).toEqual(Y.decodeStateVector(Y.encodeStateVector(doc)));
    expect(parsed?.get(doc.clientID)).toBeGreaterThan(0);
  });

  it('parses an empty state vector', () => {
    expect(parseConfirmReply(replyFor(new Y.Doc()))?.size).toBe(0);
  });

  it.each([
    ['not json', 'hello'],
    ['json null', 'null'],
    ['a number', '5'],
    ['wrong action', JSON.stringify({ action: 'pong', stateVector: 'AA==' })],
    ['missing vector', JSON.stringify({ action: 'confirm' })],
    ['vector not a string', JSON.stringify({ action: 'confirm', stateVector: 7 })],
    ['not base64', JSON.stringify({ action: 'confirm', stateVector: '!!!!' })],
    ['bad base64 length', JSON.stringify({ action: 'confirm', stateVector: 'AAA' })],
    ['trailing bytes', JSON.stringify({ action: 'confirm', stateVector: toBase64(new Uint8Array([0, 9, 9])) })],
    ['truncated vector', JSON.stringify({ action: 'confirm', stateVector: toBase64(new Uint8Array([3, 1])) })],
  ])('returns null for %s', (_name, message) => {
    expect(parseConfirmReply(message)).toBeNull();
  });
});

describe('createConnection', () => {
  let transport: FakeTransport;
  let confirms: Array<Map<number, number>>;
  let conn: Connection;
  let statuses: SyncStatus[];

  beforeEach(() => {
    vi.useFakeTimers();
    transport = new FakeTransport();
    confirms = [];
    statuses = [];
    conn = createConnection({
      transport,
      onConfirm: (sv) => confirms.push(sv),
    });
    conn.onStatusChange((s) => statuses.push(s));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts offline and does not touch the network until connect()', () => {
    expect(conn.status).toBe('offline');
    expect(transport.connectCalls).toBe(0);
    conn.connect();
    expect(transport.connectCalls).toBe(1);
  });

  it('maps transport events to statuses', () => {
    const h = transport.handlers!;
    h.onConnection('connecting');
    expect(conn.status).toBe('connecting');
    h.onConnection('connected');
    expect(conn.status).toBe('syncing');
    h.onSynced(true);
    expect(conn.status).toBe('synced');
    h.onSynced(false);
    expect(conn.status).toBe('syncing');
    h.onSynced(true);
    h.onConnection('disconnected');
    expect(conn.status).toBe('offline');
    expect(statuses).toEqual([
      'connecting',
      'syncing',
      'synced',
      'syncing',
      'synced',
      'offline',
    ]);
  });

  it('does not report synced after a disconnect and reconnect until synced again', () => {
    const h = transport.handlers!;
    h.onConnection('connected');
    h.onSynced(true);
    h.onConnection('disconnected');
    h.onConnection('connecting');
    h.onConnection('connected');
    expect(conn.status).toBe('syncing');
  });

  it('only notifies when the status changes', () => {
    const h = transport.handlers!;
    h.onConnection('connecting');
    h.onConnection('connecting');
    expect(statuses).toEqual(['connecting']);
  });

  it('unsubscribes status listeners', () => {
    const listener = vi.fn();
    const off = conn.onStatusChange(listener);
    off();
    transport.handlers!.onConnection('connecting');
    expect(listener).not.toHaveBeenCalled();
  });

  it('sends one debounced confirm request after the initial sync', () => {
    const h = transport.handlers!;
    h.onConnection('connected');
    h.onSynced(true);
    expect(transport.sent).toEqual([]);
    vi.advanceTimersByTime(300);
    expect(transport.sent).toEqual([CONFIRM_REQUEST]);
  });

  it('debounces repeated local changes into one request', () => {
    const h = transport.handlers!;
    h.onConnection('connected');
    conn.notifyLocalChange();
    vi.advanceTimersByTime(200);
    conn.notifyLocalChange();
    vi.advanceTimersByTime(200);
    expect(transport.sent).toEqual([]);
    vi.advanceTimersByTime(100);
    expect(transport.sent).toEqual([CONFIRM_REQUEST]);
  });

  it('does not request confirmation while offline', () => {
    conn.notifyLocalChange();
    vi.advanceTimersByTime(1000);
    expect(transport.sent).toEqual([]);
  });

  it('drops a waiting request when the connection is lost, then asks again after reconnect sync', () => {
    const h = transport.handlers!;
    h.onConnection('connected');
    conn.notifyLocalChange();
    h.onConnection('disconnected');
    vi.advanceTimersByTime(1000);
    expect(transport.sent).toEqual([]);
    h.onConnection('connected');
    h.onSynced(true);
    vi.advanceTimersByTime(300);
    expect(transport.sent).toEqual([CONFIRM_REQUEST]);
  });

  it('passes a valid reply to onConfirm', () => {
    const doc = new Y.Doc();
    doc.getMap('m').set('a', 1);
    transport.handlers!.onMessage(replyFor(doc));
    expect(confirms).toHaveLength(1);
    expect(confirms[0]!.get(doc.clientID)).toBe(Y.decodeStateVector(Y.encodeStateVector(doc)).get(doc.clientID));
  });

  it('ignores malformed and unrelated replies', () => {
    const h = transport.handlers!;
    h.onMessage('garbage');
    h.onMessage(JSON.stringify({ action: 'confirm', stateVector: '@@' }));
    h.onMessage(JSON.stringify({ action: 'other' }));
    expect(confirms).toEqual([]);
  });

  it('disconnect() disconnects the transport, reports offline and cancels a waiting request', () => {
    const h = transport.handlers!;
    h.onConnection('connected');
    h.onSynced(true);
    conn.disconnect();
    expect(transport.disconnectCalls).toBe(1);
    expect(conn.status).toBe('offline');
    vi.advanceTimersByTime(1000);
    expect(transport.sent).toEqual([]);
  });

  it('destroy() stops confirmations and releases the transport', () => {
    const h = transport.handlers!;
    h.onConnection('connected');
    h.onSynced(true);
    conn.destroy();
    vi.advanceTimersByTime(1000);
    expect(transport.sent).toEqual([]);
    expect(transport.destroyed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);

    // Late events from a stale handler reference are ignored.
    h.onMessage(replyFor(new Y.Doc()));
    h.onConnection('connected');
    expect(confirms).toEqual([]);
    conn.notifyLocalChange();
    vi.advanceTimersByTime(1000);
    expect(transport.sent).toEqual([]);
  });

  it('destroy() is safe to call twice and stops later connect()', () => {
    conn.destroy();
    conn.destroy();
    conn.connect();
    expect(transport.connectCalls).toBe(0);
  });
});
