/**
 * Test-only in-memory sync room. Not exported from `index.ts`.
 *
 * `FakeRoom` holds the server's copy of a document and one shared message
 * queue. Each `FakeTransport` is a `SyncTransport` for `connect.ts` and puts
 * its messages into that queue. A test decides, message by message, whether to
 * deliver (in any order, so reordering and delay), deliver and keep a copy
 * (duplicate), or drop it. A message that belongs to a link that has since been
 * closed or reopened is discarded on delivery, like data on a closed socket.
 *
 * Handshake: after a connection opens, both sides send their full state, and
 * the transport reports `synced` when the room's state arrives. A client that
 * lost messages while connected is healed by its next reconnect.
 *
 * Requirements: 2.1, 2.2, 5.2
 */
import * as Y from 'yjs';
import {
  CONFIRM_REQUEST,
  type SyncTransport,
  type TransportConnection,
  type TransportHandlers,
} from './connect.js';

/** The part of a space the room needs to hold a document. */
export interface DocLike {
  encodeState(): Uint8Array;
  applyUpdate(update: Uint8Array, origin?: unknown): void;
}

/** The part of a space a client transport needs. */
export interface ClientLike extends DocLike {
  subscribe(cb: () => void): () => void;
}

type Payload =
  | { type: 'open' }
  | { type: 'update'; update: Uint8Array; synced: boolean }
  | { type: 'confirm-request' }
  | { type: 'confirm-reply'; reply: string };

interface Message {
  direction: 'up' | 'down';
  client: FakeTransport;
  /** Link generation the message was sent on. */
  generation: number;
  payload: Payload;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export class FakeRoom {
  private queue: Message[] = [];

  /** `store` is the room's own document, for example a space opened without sync. */
  constructor(private readonly store: DocLike) {}

  /** Creates a transport for one client. Call `attach` once its space exists. */
  createTransport(): FakeTransport {
    return new FakeTransport(this);
  }

  /** Number of messages waiting for delivery. */
  get queued(): number {
    return this.queue.length;
  }

  /** @internal Used by transports. */
  enqueue(message: Message): void {
    this.queue.push(message);
  }

  /** @internal Removes every queued message of one transport. */
  discard(client: FakeTransport): void {
    this.queue = this.queue.filter((m) => m.client !== client);
  }

  /** Drops the message at `index` (wrapped into range). */
  drop(index: number): void {
    if (this.queue.length === 0) return;
    this.queue.splice(index % this.queue.length, 1);
  }

  /**
   * Delivers the message at `index` (wrapped into range), regardless of its
   * position. With `duplicate` a copy stays in the queue for a later delivery.
   */
  deliver(index: number, duplicate = false): void {
    if (this.queue.length === 0) return;
    const at = index % this.queue.length;
    const message = this.queue[at];
    if (message === undefined) return;
    if (!duplicate) this.queue.splice(at, 1);
    if (message.generation !== message.client.generation) return;
    if (message.direction === 'up') this.handleUp(message);
    else message.client.receive(message.payload);
  }

  /** Delivers every message in order, including ones created along the way. */
  deliverAll(): void {
    let guard = 100_000;
    while (this.queue.length > 0) {
      if (--guard === 0) throw new Error('FakeRoom: delivery did not settle');
      this.deliver(0);
    }
  }

  /** The room document's state vector: client ID to the number of changes held. */
  stateVector(): Map<number, number> {
    return Y.decodeStateVector(this.encodeStateVector());
  }

  private encodeStateVector(): Uint8Array {
    return Y.encodeStateVectorFromUpdate(this.store.encodeState());
  }

  private sendDown(client: FakeTransport, payload: Payload): void {
    this.enqueue({
      direction: 'down',
      client,
      generation: client.generation,
      payload,
    });
  }

  private handleUp(message: Message): void {
    const { client, payload } = message;
    switch (payload.type) {
      case 'open':
        client.markConnected();
        client.upload();
        this.sendDown(client, {
          type: 'update',
          update: this.store.encodeState(),
          synced: true,
        });
        break;
      case 'update':
        this.store.applyUpdate(payload.update);
        // Relay the new room state to every connected client.
        for (const other of this.transports) {
          if (other.state === 'connected') {
            this.sendDown(other, {
              type: 'update',
              update: this.store.encodeState(),
              synced: false,
            });
          }
        }
        break;
      case 'confirm-request':
        this.sendDown(client, {
          type: 'confirm-reply',
          reply: JSON.stringify({
            action: 'confirm',
            stateVector: toBase64(this.encodeStateVector()),
          }),
        });
        break;
      default:
        break;
    }
  }

  private readonly transports = new Set<FakeTransport>();

  /** @internal */
  register(transport: FakeTransport): void {
    this.transports.add(transport);
  }
}

export class FakeTransport implements SyncTransport {
  /** Incremented whenever the link opens or closes. Older messages are discarded. */
  generation = 0;
  state: TransportConnection = 'disconnected';
  private handlers: TransportHandlers | null = null;
  private client: ClientLike | null = null;
  private unwatch: (() => void) | null = null;
  private applying = false;
  private destroyed = false;

  constructor(private readonly room: FakeRoom) {
    room.register(this);
  }

  /** Connects the transport to the client's space and uploads its local changes. */
  attach(client: ClientLike): void {
    this.client = client;
    this.unwatch = client.subscribe(() => {
      // Remote updates applied by this transport are not uploaded again.
      if (!this.applying) this.upload();
    });
  }

  connect(): void {
    if (this.destroyed || this.state !== 'disconnected') return;
    this.generation++;
    this.setState('connecting');
    this.room.enqueue({
      direction: 'up',
      client: this,
      generation: this.generation,
      payload: { type: 'open' },
    });
  }

  disconnect(): void {
    if (this.state === 'disconnected') return;
    this.generation++;
    this.room.discard(this);
    this.setState('disconnected');
  }

  destroy(): void {
    this.disconnect();
    this.destroyed = true;
    this.unwatch?.();
    this.unwatch = null;
    this.handlers = null;
  }

  send(message: string): void {
    if (message !== CONFIRM_REQUEST || this.state !== 'connected') return;
    this.room.enqueue({
      direction: 'up',
      client: this,
      generation: this.generation,
      payload: { type: 'confirm-request' },
    });
  }

  subscribe(handlers: TransportHandlers): () => void {
    this.handlers = handlers;
    return () => {
      this.handlers = null;
    };
  }

  /** Asks the room for its state vector, as the client does after a change. */
  requestConfirm(): void {
    this.send(CONFIRM_REQUEST);
  }

  /** @internal Sends the client's full state to the room. */
  upload(): void {
    if (this.state !== 'connected' || this.client === null) return;
    this.room.enqueue({
      direction: 'up',
      client: this,
      generation: this.generation,
      payload: { type: 'update', update: this.client.encodeState(), synced: false },
    });
  }

  /** @internal The room accepted the connection. */
  markConnected(): void {
    this.setState('connected');
  }

  /** @internal Handles a message from the room. */
  receive(payload: Payload): void {
    if (this.destroyed) return;
    if (payload.type === 'update') {
      if (this.client === null) throw new Error('FakeTransport: not attached');
      this.applying = true;
      try {
        this.client.applyUpdate(payload.update);
      } finally {
        this.applying = false;
      }
      if (payload.synced && this.state === 'connected') this.handlers?.onSynced(true);
    } else if (payload.type === 'confirm-reply') {
      this.handlers?.onMessage(payload.reply);
    }
  }

  private setState(state: TransportConnection): void {
    this.state = state;
    if (state !== 'connected') this.handlers?.onSynced(false);
    this.handlers?.onConnection(state);
  }
}
