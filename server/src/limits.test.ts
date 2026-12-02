import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_MESSAGE_BYTES,
  isMessageTooLarge,
  isValidRoomName,
  messageSize,
  parseMaxMessageBytes,
} from "./limits";

describe("isValidRoomName", () => {
  it("accepts 16 and 64 characters", () => {
    expect(isValidRoomName("a".repeat(16))).toBe(true);
    expect(isValidRoomName("a".repeat(64))).toBe(true);
  });

  it("rejects 15 and 65 characters", () => {
    expect(isValidRoomName("a".repeat(15))).toBe(false);
    expect(isValidRoomName("a".repeat(65))).toBe(false);
  });

  it("accepts the full allowed character set", () => {
    expect(isValidRoomName("AZaz09_-AZaz09_-")).toBe(true);
  });

  it("rejects characters outside the set", () => {
    for (const bad of [".", "/", " ", "é", "+", "="]) {
      expect(isValidRoomName("a".repeat(15) + bad)).toBe(false);
    }
    expect(isValidRoomName("")).toBe(false);
    expect(isValidRoomName("a".repeat(16) + "\n")).toBe(false);
  });
});

describe("isMessageTooLarge", () => {
  it("allows sizes at and below the cap and rejects above", () => {
    expect(isMessageTooLarge(99, 100)).toBe(false);
    expect(isMessageTooLarge(100, 100)).toBe(false);
    expect(isMessageTooLarge(101, 100)).toBe(true);
  });
});

describe("parseMaxMessageBytes", () => {
  it("reads a positive integer", () => {
    expect(parseMaxMessageBytes("2048")).toBe(2048);
  });

  it("falls back to the default for missing or bad values", () => {
    for (const bad of [undefined, "", "abc", "0", "-5", "1.5"]) {
      expect(parseMaxMessageBytes(bad)).toBe(DEFAULT_MAX_MESSAGE_BYTES);
    }
  });
});

describe("messageSize", () => {
  it("measures strings as UTF-8 bytes and buffers by byte length", () => {
    expect(messageSize("abc")).toBe(3);
    expect(messageSize("é")).toBe(2);
    expect(messageSize(new Uint8Array(10))).toBe(10);
    expect(messageSize(new ArrayBuffer(7))).toBe(7);
  });
});
