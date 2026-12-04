/**
 * Part of the codec ported from DrD85/nano-cortex-editor (MIT, Dominik Schmidt) and
 * the AJs Creations editors and protocol notes (MIT, AJs Creations).
 */

/** Bytes or values that the Nano Cortex protocol cannot represent. */
export class CodecError extends Error {
  override name = 'CodecError';
}
