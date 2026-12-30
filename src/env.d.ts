interface ImportMetaEnv {
  /** Comma-separated Nostr relay URLs. Defaults to Trystero's public list. */
  readonly VITE_RELAYS?: string;
  /** Where to load TinyASR models from. Defaults to Hugging Face. */
  readonly VITE_MODELS_URL?: string;
}

/** Newer than TypeScript's own types. */
interface RTCRtpEncodingParameters {
  codec?: RTCRtpCodec;
}
