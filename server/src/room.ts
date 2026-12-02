import type { Connection, WSMessage } from "partyserver";
import { YServer } from "y-partyserver";
import * as Y from "yjs";
import { encodeConfirmReplyFromVector, isConfirmRequest } from "./confirm";
import { loadChunked, saveChunked } from "./chunk-storage";
import { isMessageTooLarge, messageSize, parseMaxMessageBytes } from "./limits";

/** WebSocket close code 1009: message too big. */
const CLOSE_TOO_BIG = 1009;

export interface RoomEnv {
  MAX_MESSAGE_BYTES?: string;
}

/**
 * One Durable Object per space. It relays Yjs updates, keeps a copy of the
 * document in its own storage, and answers `confirm` with its state vector.
 * It never decides what is true: merging is done by Yjs.
 */
export class RevenantRoom extends YServer<RoomEnv> {
  static callbackOptions = {
    debounceWait: 2000,
    debounceMaxWait: 10000,
    timeout: 5000,
  };

  async onLoad(): Promise<void> {
    const saved = await loadChunked(this.ctx.storage);
    if (saved) Y.applyUpdate(this.document, saved);
  }

  async onSave(): Promise<void> {
    await this.#persist();
  }

  // Saves run one at a time: each save reads the previous generation number.
  #saveQueue: Promise<unknown> = Promise.resolve();

  /**
   * Saves the current document and returns the state vector of exactly the
   * state that was saved. Updates that arrive during the save are not in it.
   */
  #persist(): Promise<Uint8Array> {
    const run = async (): Promise<Uint8Array> => {
      const snapshot = Y.encodeStateAsUpdate(this.document);
      const stateVector = Y.encodeStateVectorFromUpdate(snapshot);
      await saveChunked(this.ctx.storage, snapshot);
      return stateVector;
    };
    const result = this.#saveQueue.then(run, run);
    this.#saveQueue = result.catch(() => undefined);
    return result;
  }

  /**
   * y-partyserver calls this without awaiting it, so errors are handled here.
   * A confirm reply is sent only after the state it reports is in storage. If
   * the save fails, no reply is sent and the client keeps its records pending.
   */
  async onCustomMessage(connection: Connection, message: string): Promise<void> {
    if (!isConfirmRequest(message)) return;
    try {
      const stateVector = await this.#persist();
      this.sendCustomMessage(
        connection,
        encodeConfirmReplyFromVector(stateVector),
      );
    } catch (err) {
      console.error("confirm: could not save the document", err);
    }
  }

  onMessage(connection: Connection, message: WSMessage): void {
    const max = parseMaxMessageBytes(this.env.MAX_MESSAGE_BYTES);
    if (isMessageTooLarge(messageSize(message), max)) {
      connection.close(CLOSE_TOO_BIG, "Message too big");
      return;
    }
    super.onMessage(connection, message);
  }
}
