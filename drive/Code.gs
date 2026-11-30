// Toki Clips uploader (Google Apps Script, deployed as a web app in the owner's account).
// It never receives the video itself: for each file it opens a Google Drive upload session
// in the "Toki Clips" folder and returns its address; the pipeline then sends the file
// straight to Google. Only files named like 2026-12-01_blocktown_best-moments.mp4 / .json
// are accepted, and only into this one folder.
var FOLDER_ID = '1zGGOTBfXdiAB2OvyVZ1EHExeWCVg2Kxd';
var NAME = /^[0-9]{4}-[0-9]{2}-[0-9]{2}_[a-z0-9-]+_[a-z0-9-]+(_[a-z0-9-]+)?\.(mp4|json)$/;

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return reply({ error: 'bad request' }); }
  var name = String(req.name || '');
  if (!NAME.test(name)) return reply({ error: 'bad name' });
  var type = /\.mp4$/.test(name) ? 'video/mp4' : 'application/json';
  var size = Number(req.size || 0);
  if (!(size > 0 && size < 300 * 1024 * 1024)) return reply({ error: 'bad size' });
  var folder = DriveApp.getFolderById(FOLDER_ID);
  if (req.replace) {
    var old = folder.getFilesByName(name);
    while (old.hasNext()) old.next().setTrashed(true);
  }
  var res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size) },
    payload: JSON.stringify({ name: name, parents: [FOLDER_ID], mimeType: type }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) return reply({ error: 'drive ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300) });
  var h = res.getHeaders();
  return reply({ uploadUrl: h.Location || h.location, folderUrl: folder.getUrl() });
}

function doGet() {
  return reply({ ok: true, folder: DriveApp.getFolderById(FOLDER_ID).getName() });
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
