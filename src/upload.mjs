// Uploads a run's video and its .json to the "Toki Clips" folder in Google Drive.
//   node src/upload.mjs --run runs/2026-12-01
//
// Main way: the Apps Script web app in drive/Code.gs, deployed in the owner's Google account.
// Its address is the environment variable TOKI_DRIVE_UPLOAD_URL. It opens an upload session in
// the folder and the file goes straight to Google (any size).
//
// Without it nothing is uploaded: the Google Drive connector cannot carry a video (it refuses
// anything over a few MB per call), so the run reports the video as not uploaded.
import fs from 'node:fs';
import path from 'node:path';
import { args, log, readJson, writeJson } from './util.mjs';

async function viaScript(endpoint, file, name, type) {
  const size = fs.statSync(file).size;
  // Apps Script answers a POST with a redirect to the result, which fetch follows as a GET.
  const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ name, size, replace: true }), redirect: 'follow' });
  const text = await r.text();
  let j;
  try { j = JSON.parse(text); } catch { throw new Error(`uploader answered ${r.status}: ${text.slice(0, 200)}`); }
  if (!j.uploadUrl) throw new Error(`uploader: ${j.error ?? 'no upload address'}`);
  for (let i = 1; ; i++) {
    const put = await fetch(j.uploadUrl, { method: 'PUT', headers: { 'Content-Type': type, 'Content-Length': String(size) }, body: fs.readFileSync(file) });
    if (put.ok) { const d = await put.json(); return { id: d.id, link: d.webViewLink, folder: j.folderUrl }; }
    if (i >= 3) throw new Error(`Drive upload ${put.status}: ${(await put.text()).slice(0, 300)}`);
    await new Promise((res) => setTimeout(res, 3000 * i));
  }
}

export async function upload(runDir) {
  const info = readJson(path.join(runDir, 'upload.json'));
  if (!info) throw new Error('upload.json missing: run log.mjs --stage upload first');
  const video = path.join(runDir, 'final.mp4'), meta = path.join(runDir, info.name + '.json');
  const endpoint = process.env.TOKI_DRIVE_UPLOAD_URL;
  const result = { name: info.name, at: new Date().toISOString() };
  if (endpoint) {
    try {
      result.video = await viaScript(endpoint, video, info.name + '.mp4', 'video/mp4');
      result.json = await viaScript(endpoint, meta, info.name + '.json', 'application/json');
      result.via = 'apps-script';
      log(`uploaded ${info.name}.mp4 and .json: ${result.video.link ?? result.video.id}`);
    } catch (e) {
      result.error = e.message;
      log(`upload through the Apps Script failed: ${e.message}`);
    }
  } else result.error = 'TOKI_DRIVE_UPLOAD_URL is not set';
  if (!result.via) result.via = 'none';
  writeJson(path.join(runDir, 'upload-result.json'), result);
  return result;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'upload.mjs') {
  const a = args();
  upload(path.resolve(a.run)).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
