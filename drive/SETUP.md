# Setting up the Drive uploader (once, about 3 minutes)

The Google Drive connector refuses files over 10 MB, and a 25-second video at full quality is
about 30 MB. This small Google Apps Script runs in **your** Google account and lets the daily run
upload into the "Toki Clips" folder only. It never stores a password or key: it opens an upload
session in that folder and the video goes straight to Google.

1. Open <https://script.google.com> (signed in as the Google account that owns "Toki Clips") and
   click **New project**.
2. Delete what is in the editor and paste all of [`Code.gs`](Code.gs). Name the project
   "Toki Clips uploader" and save (Ctrl/Cmd + S).
3. Click **Deploy → New deployment**. Click the gear next to "Select type" and choose
   **Web app**. Set:
   - Description: `Toki Clips uploader`
   - Execute as: **Me**
   - Who has access: **Anyone**
   Click **Deploy**.
4. Google asks you to authorise it: **Authorize access**, choose your account. It says Google
   hasn't verified the app (it is your own script): **Advanced → Go to Toki Clips uploader
   (unsafe) → Allow**. It asks for Drive (to create the files in the folder) and "connect to an
   external service" (to start the upload).
5. Copy the **Web app URL** (it ends in `/exec`).
6. In Claude, open the cloud environment **Toki-Marketing** (environment menu in the session's
   title bar → Edit) and add an **environment variable**:
   `TOKI_DRIVE_UPLOAD_URL=<the URL you copied>`
   Save. The next session picks it up.

The URL is like a key: anyone who has it can put files named like
`2026-12-01_blocktown_best-moments.mp4` into that one folder (nothing else: no reading,
no other folders). Don't share it. To revoke it: **Deploy → Manage deployments → Archive**.

Check: open the URL in a browser; it should show `{"ok":true,"folder":"Toki Clips"}`.
