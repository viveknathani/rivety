# rivety

A multi-user research-agent demo built with Rivet, Express, Parallel Search, OpenAI, and the Vercel AI SDK.

Each user gets an isolated Rivet actor that stores topics, findings, research history, and schedules.

## setup

Requires Node.js 22+.

```bash
npm install
cp .env.example .env
```

Add your API keys to `.env`:

```env
PARALLEL_API_KEY=
OPENAI_API_KEY=
```

## run

```bash
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

Express runs on port `3000`. The local Rivet Engine runs on port `6420`.

## architecture

- `runtime.ts` — actor definitions and research pipeline
- `index.ts` — Express API and web UI

## license

[MIT](./LICENSE)
