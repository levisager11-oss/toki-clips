// ElevenLabs: voice (Eleven v4 with audio tags and word timings), music (Eleven Music), and
// speech-to-text for checking the finished video. The key is never in this repository: in the
// cloud environment the network proxy adds it to every request to api.elevenlabs.io. Elsewhere,
// set ELEVENLABS_API_KEY.
//
// Every paid call is cached by its inputs (runs/cache), so re-rendering after a failed check
// never pays twice, and every call adds its credits to `ledger`.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ROOT, readJson } from './util.mjs';

// ELEVENLABS_API_URL points the calls at a stand-in server when testing the pipeline without the key.
const API = process.env.ELEVENLABS_API_URL || 'https://api.elevenlabs.io';
const CACHE = path.join(ROOT, 'runs', 'cache');
fs.mkdirSync(CACHE, { recursive: true });

// What this video's paid parts cost. A part taken from the cache was paid for by an earlier try of
// the same video (a re-render after a failed check), so it still counts towards this video.
export const ledger = { credits: 0, newCredits: 0, items: [] };
const note = (what, credits, cached) => { ledger.credits += credits; if (!cached) ledger.newCredits += credits; ledger.items.push({ what, credits, cached }); };

function headers(json = true) {
  const h = {};
  if (json) h['Content-Type'] = 'application/json';
  // In the cloud environment the proxy adds the key to requests that carry none.
  if (process.env.ELEVENLABS_API_KEY) h['xi-api-key'] = process.env.ELEVENLABS_API_KEY;
  return h;
}
const hash = (o) => crypto.createHash('sha256').update(JSON.stringify(o)).digest('hex').slice(0, 20);

async function call(url, init, tries = 3) {
  for (let i = 1; ; i++) {
    const r = await fetch(API + url, init);
    if (r.ok) return r;
    const body = await r.text();
    if (i >= tries || r.status < 500 && r.status !== 429) throw new Error(`ElevenLabs ${url} ${r.status}: ${body.slice(0, 400)}`);
    await new Promise((res) => setTimeout(res, 2000 * i));
  }
}

export async function subscription() {
  const r = await call('/v1/user/subscription', { headers: headers(false) });
  const d = await r.json();
  return { used: d.character_count, limit: d.character_limit, left: d.character_limit - d.character_count, tier: d.tier, overage: Number(d.current_overage?.amount ?? 0), resetsAt: d.next_character_count_reset_unix };
}

/** Text to speech with word timings. Returns { file, alignment, duration }. */
export async function speak(text, voiceId, model = 'eleven_v4', settings = undefined) {
  const key = hash({ text, voiceId, model, settings });
  const file = path.join(CACHE, `vo-${key}.mp3`), meta = path.join(CACHE, `vo-${key}.json`);
  if (fs.existsSync(file) && fs.existsSync(meta)) { const m = readJson(meta); note('voice', m.credits, true); return { file, ...m }; }
  const body = { text, model_id: model, ...(settings ? { voice_settings: settings } : {}) };
  const r = await call(`/v1/text-to-speech/${voiceId}/with-timestamps?output_format=mp3_44100_128`, { method: 'POST', headers: headers(), body: JSON.stringify(body) });
  const credits = Number(r.headers.get('character-cost') ?? Math.ceil(text.length * 0.4));
  const d = await r.json();
  fs.writeFileSync(file, Buffer.from(d.audio_base64, 'base64'));
  const m = { alignment: d.alignment, credits, duration: d.alignment.character_end_times_seconds.at(-1) };
  fs.writeFileSync(meta, JSON.stringify(m));
  note('voice', credits, false);
  return { file, ...m };
}

// Eleven Music costs about 12.5 credits per second on the Starter plan (measured).
export const MUSIC_CREDITS_PER_SECOND = 12.5;

/** An instrumental track of exactly `ms` milliseconds. */
export async function compose(prompt, ms) {
  const key = hash({ prompt, ms });
  const file = path.join(CACHE, `music-${key}.mp3`);
  const credits = Math.ceil((ms / 1000) * MUSIC_CREDITS_PER_SECOND);
  if (fs.existsSync(file)) { note('music', credits, true); return { file, credits }; }
  const r = await call('/v1/music?output_format=mp3_44100_192', { method: 'POST', headers: headers(), body: JSON.stringify({ prompt, music_length_ms: ms, force_instrumental: true, model_id: 'music_v1' }) }, 2);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  note('music', credits, false);
  return { file, credits };
}

/** Speech to text, to check what the finished video actually says. */
export async function transcribe(file) {
  const form = new FormData();
  form.set('model_id', 'scribe_v1');
  form.set('tag_audio_events', 'false');
  form.set('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  const r = await call('/v1/speech-to-text', { method: 'POST', headers: headers(false), body: form });
  const credits = Number(r.headers.get('character-cost') ?? 5);
  note('check', credits, false);
  const d = await r.json();
  return d.text ?? '';
}
