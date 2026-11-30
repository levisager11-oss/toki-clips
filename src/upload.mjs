// Uploads a run's video and its .json to the "Toki Clips" folder in Google Drive.
//   node src/upload.mjs --run runs/2026-12-01
//
// Main way: the Apps Script web app in drive/Code.gs, deployed in the owner's Google account.
// Its address is the environment variable TOKI_DRIVE_UPLOAD_URL. It opens an upload session in
// the folder and the file goes straight to Google (any size).
//
// Without it: the run makes a copy under 10 MB (upload-small.mp4) and the daily session uploads
// that and the .json with the Google Drive connector (create_file with a file reference). The
// connector refuses anything over 10 MB, so that copy has a lower bitrate.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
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

/** A copy that fits the connector's 10 MB limit (two-pass, so it lands just under). */
export function smallCopy(src, dst, maxBytes = 9.6e6) {
  const dur = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).toString();
  const audio = 128e3;
  const video = Math.floor((maxBytes * 8) / dur - audio - 60e3);
  const log1 = path.join(path.dirname(dst), 'x264pass');
  for (const pass of [1, 2]) {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-c:v', 'libx264', '-preset', 'slow', '-b:v', String(video), '-pass', String(pass), '-passlogfile', log1,
      ...(pass === 1 ? ['-an', '-f', 'mp4', '/dev/null'] : ['-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', dst])]);
  }
  for (const f of fs.readdirSync(path.dirname(dst))) if (f.startsWith('x264pass')) fs.rmSync(path.join(path.dirname(dst), f));
  return dst;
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
  if (!result.via) {
    // Fallback for the Google Drive connector.
    const small = smallCopy(video, path.join(runDir, 'upload-small.mp4'));
    const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
    result.via = 'connector';
    result.connector = {
      note: 'Upload these two with the Google Drive connector: create_file, parentId = the folder id, disableConversionToGoogleType = true, base64Content = the file reference.',
      folderId: readJson(path.resolve(runDir, '..', '..', 'config.json')).drive.folderId,
      files: [
        { title: info.name + '.mp4', contentMimeType: 'video/mp4', base64Content: `sha256:${sha(small)}:${path.resolve(small)}`, bytes: fs.statSync(small).size },
        { title: info.name + '.json', contentMimeType: 'application/json', base64Content: `sha256:${sha(meta)}:${path.resolve(meta)}`, bytes: fs.statSync(meta).size },
      ],
    };
    log(`connector fallback ready: ${(fs.statSync(small).size / 1e6).toFixed(1)} MB copy; see upload-result.json`);
  }
  writeJson(path.join(runDir, 'upload-result.json'), result);
  return result;
}

if (process.argv[1] && path.basename(process.argv[1]) === 'upload.mjs') {
  const a = args();
  upload(path.resolve(a.run)).then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
}
