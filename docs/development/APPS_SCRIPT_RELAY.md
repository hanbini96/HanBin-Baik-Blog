# Inquiry emails: Apps Script Gmail relay

When someone submits `/hire`, the `submit-inquiry` Edge Function saves the row,
then POSTs it to an Apps Script web app that sends two emails from your Gmail:

- **Alert to you** (`NOTIFY_EMAIL`), reply-to = the submitter
- **Confirmation to them**, reply-to = you. It is a fixed message with nothing
  the submitter typed, so the form can't be used to send text to strangers.

Optionally, it logs each inquiry to a Google Sheet.

```
/hire → submit-inquiry (Supabase) ──HTTPS + secret──▶ Apps Script web app ──▶ Gmail (MailApp)
                                                                          └─▶ Google Sheet (optional)
```

**Why not SMTP or Resend:** Supabase Edge Functions can't open SMTP ports 25/587.
Apps Script sends from your Gmail with no DNS setup and no extra vendor. A consumer
Gmail account can email 100 recipients/day (2 per inquiry). Emails are best-effort:
a relay failure is logged but the inquiry is still saved.

Until the two `GMAIL_RELAY_*` secrets are set, no email is sent and `/hire` does
not promise one, so merging before setup is safe.

## Setup in the browser (required, ~10 min)

Never paste the values below into chat, an issue or a pull request.

1. **Make the shared secret.** Run `openssl rand -hex 32` and keep the result in
   your password manager. You use it in steps 4 and 6.
2. **Create the script.** Sign in as the Gmail account that should send the mail,
   open <https://script.new>, and name the project "Inquiry relay".
3. **Add the code.**
   - Replace everything in `Code.gs` with `apps-script/inquiry-relay/Code.js`.
   - Project Settings (gear) → tick **Show "appsscript.json" manifest file in editor**.
   - Back in the editor, replace `appsscript.json` with
     `apps-script/inquiry-relay/appsscript.json`. Save both.
4. **Add script properties.** Project Settings → Script properties:

   | Property | Value |
   | --- | --- |
   | `RELAY_SECRET` | the secret from step 1 |
   | `NOTIFY_EMAIL` | the inbox that should get alerts |
   | `SENDER_NAME` | optional, default `HanBin Marrero-Baik` |
   | `LEAD_SHEET_ID` | optional, ID from a Google Sheet's URL |

5. **Authorize and deploy.**
   - In the editor choose `doGet` → **Run** → approve. Google may warn that the app
     is unverified, because it is your own script: Advanced → Go to Inquiry relay.
   - **Deploy → New deployment → Web app**, Execute as **Me**, Who has access
     **Anyone** → Deploy. Copy the **Web app URL** ending in `/exec`.
6. **Add two GitHub secrets.** Repo → Settings → Secrets and variables → Actions:

   | Secret | Value |
   | --- | --- |
   | `GMAIL_RELAY_URL` | the `/exec` URL from step 5 |
   | `GMAIL_RELAY_SECRET` | the secret from step 1 (same as `RELAY_SECRET`) |

7. **Deploy.** Merge the pull request, or if it is already merged, run Actions →
   **Supabase DB** → Run workflow. `db.yml` copies both secrets into Supabase and
   redeploys `submit-inquiry`.

To change the code later, paste the new version, then Deploy → **Manage
deployments** → edit → **New version**. This keeps the same URL.

## Test with one real inquiry

1. Open the `/exec` URL in a private window. Expect `{"ok":true,"remainingQuota":…}`.
   A Google sign-in page means access is not set to **Anyone**.
2. On <https://hanbinbaik.dev/hire/>, submit the form using an email address you can
   open that is **not** `NOTIFY_EMAIL`. Take more than 3 seconds; faster submits
   are treated as bots and silently dropped.
3. Check each result:
   - The page says the request was received and mentions a confirmation email.
   - The alert reaches `NOTIFY_EMAIL`, and Reply is addressed to the test address.
   - The confirmation reaches the test address (check spam), and Reply is addressed to you.
   - The inquiry is listed at <https://hanbinbaik.dev/inbox/>. Mark it as spam to
     keep it out of your real leads.

If an email is missing, check Supabase → Edge Functions → `submit-inquiry` → Logs:

| Log | Meaning |
| --- | --- |
| `GMAIL_RELAY_URL/SECRET not set` | Step 6 or 7 is not done |
| `unauthorized` | `RELAY_SECRET` and `GMAIL_RELAY_SECRET` differ |
| `partial_failure` | One email failed; the log names which one and why |

Apps Script → Executions shows the same errors from Google's side.

## Optional: deploy code changes with clasp from CI

Skip this unless you change `Code.js` often. It needs a Google login token stored
in GitHub (`CLASPRC_JSON`) that can manage your scripts and Google Cloud projects,
which is far more access than the relay itself needs. With none of these secrets
set, the deploy steps in `apps-script.yml` are skipped.

1. Turn on the Apps Script API: <https://script.google.com/home/usersettings>.
2. Run `npm install -g @google/clasp@3.4.1`, then `clasp login`.
3. Add these GitHub secrets:

   | Secret | Value |
   | --- | --- |
   | `CLASPRC_JSON` | whole contents of `~/.clasprc.json` |
   | `APPS_SCRIPT_ID` | Project Settings → IDs → Script ID |
   | `APPS_SCRIPT_DEPLOYMENT_ID` | Deploy → Manage deployments → Deployment ID (`AKfy…`) |

After that, merging a change under `apps-script/` pushes the code and updates the
same deployment, so the URL never changes. Don't use `clasp create-script` in this
folder: it overwrites `appsscript.json` with Google's default.

If CI starts failing with an auth error, run `clasp login` again and update
`CLASPRC_JSON`. Adding an OAuth scope to `appsscript.json` needs one manual run in
the editor to approve it.
