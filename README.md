# Sunline · Voice lead desk

A small web app for talking to Sunline, a voice agent that qualifies inbound leads for Sunfield Solar, a fictional home solar installer. You speak to the agent in the browser and the lead card fills in while you talk.

## How it works

- The browser starts a web call with the [Vapi Web SDK](https://docs.vapi.ai/quickstart/web). Vapi handles speech to text, the language model (GPT-4.1) and the voice.
- The agent's prompt and tools live in this repo (`src/prompt.ts`, `src/agent.ts`) and are sent with each call.
- The agent has two tools: Vapi's `endCall`, and `update_lead`, a client-side function tool. When the agent learns a fact it calls `update_lead`, the SDK delivers the call to the browser, and `src/useCall.ts` merges it into the lead card.
- Finished calls (lead and transcript) are kept in the browser's `localStorage` only. There is no backend, calendar or CRM.
- "Play a scripted call" replays a fixed conversation without contacting Vapi, so the desk can be seen without a key or a microphone.

## Run it

```bash
npm install
cp .env.example .env   # then paste your Vapi public key
npm run dev
```

## Deploy

The repo deploys itself to GitHub Pages: `.github/workflows/pages.yml` builds and publishes on every push to `main`. One-time setup in the repository settings: under Pages, set the source to "GitHub Actions"; under Secrets and variables, Actions, Variables, add `VITE_VAPI_PUBLIC_KEY` (the public key, never the private one). Without the variable the site still works, but only the scripted call is available. In the Vapi dashboard, restrict the public key to the deployed domain, since every call spends Vapi credits. Any other static host works too (`npm run build` outputs `dist/`).
