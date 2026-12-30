# Tincan

[![CI](https://github.com/Sanoy24/tincan/actions/workflows/ci.yml/badge.svg)](https://github.com/Sanoy24/tincan/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

Video calls for two people who don't share a language. You speak yours, they read theirs, and no server hears either
of you.

**[Start a call](https://sanoy24.github.io/tincan/)** in desktop Chrome and send the link to someone.

![A call in Tincan. A llama speaks Spanish, and an English translation appears over the video with the original words underneath.](docs/call.jpg)

<sub>A real call with live captions. The voices are synthetic, and stills from <i>Caminandes</i> and <i>Big Buck Bunny</i> stand in for the cameras. [Credits](NOTICE)</sub>

Tincan is built on [TinyASR](https://github.com/dkaraush/tinyasr), Telegram's new open source speech recognition. It is
small enough to run live in a browser tab, so there is no account, no install and no API key. When the connection gets
too weak for sound, the captions keep the conversation going.

> [!NOTE]
> This is an early version, tested so far with English and Spanish in desktop Chrome.

## Run it yourself

You need [Node.js](https://nodejs.org) 22 or newer and desktop Chrome.

```sh
git clone https://github.com/Sanoy24/tincan.git
cd tincan
npm install
npm run dev
```

Open the address it prints, pick your language and start a call. To try it alone, open the call link in a second
window and join in another language.

The first call downloads a 30–39 MB speech model for your language. After that it loads from the browser's cache.

To call someone on another device from your own copy, serve it over HTTPS. Browsers block the microphone on plain
HTTP everywhere except `localhost`. `npm run build` writes a static site to `dist/` that any static host can serve.

## How it works

```mermaid
flowchart LR
  subgraph A[Your browser]
    mic[Microphone] --> asr[TinyASR]
  end
  subgraph B[Their browser]
    tr[Chrome Translator] --> cap[Captions]
  end
  asr -- text --> tr
  A <-- video and audio --> B
```

1. **Your browser transcribes you.** [TinyASR](https://github.com/dkaraush/tinyasr), compiled to WebAssembly, listens
   to your microphone in a worker. It gets clean audio, before the call compresses it.
2. **Text goes straight to the other browser** over the same peer-to-peer connection as the video.
3. **Their browser translates it** with Chrome's built-in
   [Translator API](https://developer.chrome.com/docs/ai/translator-api). Words appear as you say them and settle once
   the sentence ends. The original stays visible under the translation.

### When the connection gets weak

Each browser watches what it sends and gives up the least important part first.

| Connection                 | What gets through                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Good                       | Video, sound and captions                                                                                         |
| Too weak for video         | Sound and captions                                                                                                |
| Too weak for sound as well | Captions, read out by a voice on the other person's computer if it has one. In our tests this held up at 10 kbps. |

The voice waits for a pause before it speaks, and your microphone is off while it does, so it is never mistaken for
you. Sound and video come back by themselves when the connection recovers.

## Browser support

|                        | Calls       | Your speech as captions | Translation                 |
| ---------------------- | ----------- | ----------------------- | --------------------------- |
| Chrome 138+ on desktop | Yes         | Yes                     | Yes                         |
| Edge 148+ on desktop   | Should work | Should work             | Should work                 |
| Chrome 161+ on Android | Should work | Should work             | Should work                 |
| Firefox, Safari        | Untested    | Untested                | No, captions stay as spoken |

Only desktop Chrome is tested so far. Reports from other browsers are welcome.

## Languages

Arabic, Bengali, Bulgarian, Chinese, Croatian, Czech, Danish, Dutch, English, Finnish, French, German, Greek, Hebrew,
Hindi, Hungarian, Indonesian, Italian, Japanese, Kannada, Korean, Lithuanian, Marathi, Norwegian, Polish, Portuguese,
Romanian, Russian, Slovak, Slovenian, Spanish, Swedish, Tamil, Telugu, Thai, Turkish, Ukrainian and Vietnamese.

Accuracy differs a lot between them. TinyASR publishes
[error rates per language](https://dkaraush.github.io/tinyasr/benchmark.html).

## Privacy

- Video, audio and captions travel directly between the two browsers, encrypted by WebRTC.
- To find each other, the browsers exchange an encrypted handshake through public [Nostr](https://nostr.com) relays,
  using [Trystero](https://github.com/dmotz/trystero). The key is in the part of the link after `#`, which browsers
  don't send to servers. Anyone who has the link can join, so share it privately.
- Relays see your IP address, and so does the person you call. That is how peer-to-peer connections work.
- Speech models come from Hugging Face and translation models from Google. Both see a download, not what you say.

## Limitations

- **Some networks block direct calls.** Tincan has no TURN relay, so strict corporate or mobile networks may fail to
  connect.
- **Two people per call.** Anyone else with the link waits until someone leaves.
- **Captions make mistakes,** more so with noise, strong accents and names. Don't rely on them for medical, legal or
  safety matters.

## Development

```sh
npm test           # unit tests
npm run test:e2e   # real calls between Chrome windows, with a scripted conversation as the microphone
npm run format     # Prettier
npm run build
```

The end-to-end tests need Chrome installed. They run their own relay and keep speech models in `.cache/`.

| Path             | What lives there                                             |
| ---------------- | ------------------------------------------------------------ |
| `src/speech/`    | Microphone capture, the TinyASR engine and sentence building |
| `src/translate/` | Queueing and translating captions                            |
| `src/call/`      | Call links, the peer connection and its messages             |
| `src/ui/`        | Styles, captions, controls and animation                     |
| `e2e/`           | Two-browser tests and the local relay they use               |

Two build-time settings are available:

| Variable          | Default                                                                       |
| ----------------- | ----------------------------------------------------------------------------- |
| `VITE_RELAYS`     | Trystero's public relays. Takes a comma-separated list of `wss://` addresses. |
| `VITE_MODELS_URL` | TinyASR's models on Hugging Face, pinned to one revision.                     |

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Tincan is an independent project and is not affiliated with Telegram.

[Apache License 2.0](LICENSE). Third-party components are listed in [NOTICE](NOTICE).
