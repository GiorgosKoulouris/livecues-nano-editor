/** Helpers the codec tests share. */
import { messageBytes, parseFrame } from './frame.ts';
import { decodeAs, encodeMessage, type KnownType, type MessageValue } from './messages.ts';
import { encodeVarint } from './proto.ts';

export const unhex = (hex: string) =>
  Uint8Array.from(hex.trim().split(/\s+/), (b) => Number.parseInt(b, 16));
export const toHex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
export const unbase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
/** A Model id as the notes write it: its varint bytes in hex. */
export const varintHex = (id: number) =>
  toHex(Uint8Array.from(encodeVarint(id))).replaceAll(' ', '');

// The pedal's side, for tests of `next`.

/** What `Reassembler` hands on for a message the pedal sends. */
export const fromPedal = <K extends KnownType>(type: K, value: MessageValue<K>) => ({
  received: messageBytes(encodeMessage(type, value)),
});
/** A recorded message body of a given type, as `next` takes it. */
export const recorded = (type: number, body: Uint8Array) => ({
  received: messageBytes({ type, body }),
});
/** The fields of a command's frame, which must be of the type given. */
export const sentValue = <K extends KnownType>(type: K, frame: Uint8Array) =>
  decodeAs(type, parseFrame(frame));
