# Deploying to Hostinger (domain at Squarespace)

This guide is for the Hostinger **Business / Unlimited** web hosting plan, which runs Node.js apps. You will create two websites on the plan:

| Website | What runs there | Folder in this repo |
|---|---|---|
| `yourdomain.com` | Frontend (React) | `frontend/vite-project` |
| `api.yourdomain.com` | Backend (Node/Express) | `backend` |

Both deploy from GitHub and redeploy automatically on every push to `main`.

Replace `yourdomain.com` with your real domain everywhere below.

---

## 1. Point the domain from Squarespace to Hostinger

Do this first, because DNS changes can take up to 24 hours.

1. In **hPanel**, find Hostinger's nameservers. They are shown when you add a domain that is registered elsewhere, usually `ns1.dns-parking.com` and `ns2.dns-parking.com`. Use the values hPanel shows.
2. In **Squarespace**, go to **Domains → yourdomain.com → DNS → Domain Nameservers → Use custom nameservers**, and enter Hostinger's two nameservers.

> **Email warning:** after this change, Hostinger manages all DNS records. If you use email on this domain (for example Google Workspace), copy its `MX` and `TXT` records from Squarespace **before** switching, and add them again in hPanel under **DNS / Nameservers**.

---

## 2. Create the database

1. hPanel → **Databases → MySQL Databases** → create a database, a user and a strong password.
   Hostinger adds a prefix, so the full names look like `u123456789_forum` and `u123456789_forumuser`. Write down the **full** names and the password.
2. Open **phpMyAdmin** next to the new database, select the database on the left, then **Import** → choose `backend/db/schema.sql` from this repo → **Go**.
3. Check that the database now has **34 tables**.

> **Warning:** `schema.sql` deletes every table before creating it. Import it **once**. Never import it again once the site has real data.

---

## 3. Deploy the backend (`api.yourdomain.com`)

1. hPanel → add a new website for the subdomain `api.yourdomain.com` as **its own website** (not a subfolder), and choose **Node.js web app**.
2. Choose **Import from GitHub** and select this repository, branch `main`.
3. **Build settings:**

   | Setting | Value |
   |---|---|
   | Root directory | `backend` |
   | Framework preset | Express (or Other) |
   | Node version | 24.x (or 22.x) |
   | Package manager | npm |
   | Build command | none |
   | Entry file | `index.js` |

4. **Environment variables.** Paste these lines and fill in your values:

   ```
   NODE_ENV=production
   TRUST_PROXY=1
   DB_HOST=127.0.0.1
   DB_PORT=3306
   DB_USER=u123456789_forumuser
   DB_PASS=your-database-password
   DB_NAME=u123456789_forum
   JWT_SECRET=paste-a-new-random-secret
   GEMINI_API_KEY=your-gemini-key
   CLIENT_URL=https://yourdomain.com
   FRONTEND_URL=https://yourdomain.com
   AVATAR_UPLOAD_DIR=/home/u123456789/forum-uploads/avatars
   RAG_UPLOAD_DIR=/home/u123456789/forum-uploads/rag
   ```

   - `u123456789` is your hosting username, shown in hPanel (for example in **File Manager** or the account details).
   - `DB_HOST` must be `127.0.0.1`. `localhost` causes an "Access denied … @'::1'" error on new Node versions.
   - Create `JWT_SECRET` on your computer with:
     `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
   - The two `UPLOAD_DIR` folders are **outside** the app folder on purpose: Hostinger replaces the app folder on every deploy, so uploads stored inside it would be deleted. The backend creates the folders itself.
   - Optional, for verification and password-reset emails: `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME`.
   - If Hostinger adds a `DATABASE_URL` variable automatically, you can leave it. This app reads the `DB_*` values.

5. **Deploy.** When it finishes, open `https://api.yourdomain.com/health`. It should show `{"status":"ok", ...}`.

---

## 4. Deploy the frontend (`yourdomain.com`)

1. hPanel → add a website for `yourdomain.com`, choose **Node.js web app → Import from GitHub**, same repository and branch.
2. **Build settings:**

   | Setting | Value |
   |---|---|
   | Root directory | `frontend/vite-project` |
   | Framework preset | Vite |
   | Node version | 24.x (or 22.x) |
   | Build command | `npm run build` |
   | Output directory | `dist` |
   | Entry file | **leave empty** |

3. **Environment variable:**

   ```
   VITE_API_BASE_URL=https://api.yourdomain.com
   ```

   No trailing slash. Vite builds this value into the site, so **redeploy** whenever you change it.
4. **Deploy**, then open `https://yourdomain.com`.

The repository includes `frontend/vite-project/public/.htaccess`, which sends every address that isn't a real file to `index.html`. This makes links such as `/verify-email?token=…`, `/reset-password` and page refreshes work.

> **Important:** leave **Entry file** empty for the frontend. With an entry file set, Hostinger treats the site as a Node.js server, publishes nothing to `public_html`, and the site returns 403.

SSL (HTTPS) is installed automatically once the domain points to Hostinger. If HTTPS doesn't work, check hPanel → **Security → SSL**.

---

## 5. Test everything

On `https://yourdomain.com`:

1. Register and log in.
2. Post a question, answer another one, react and comment.
3. Upload a profile picture.
4. Upload a PDF on the documents page and ask the chatbot about it.
5. Push any small change to GitHub, wait for the redeploy, and check that your profile picture is **still there**. This confirms uploads are stored outside the app folder.

---

## Updating the site later

- Push to `main` on GitHub. Hostinger redeploys both apps.
- Database changes: apply the new file from `backend/db/migrations/` in phpMyAdmin (**SQL** tab). **Never** import `schema.sql` again.

## Troubleshooting

| Problem | Fix |
|---|---|
| `/health` doesn't load | Check the backend's deployment log in hPanel. Most often a variable is missing or wrong (`CLIENT_URL` is required in production). |
| "Failed to connect to the database" in the log | Check `DB_HOST=127.0.0.1` and the **full** prefixed database name and user. |
| Browser shows a CORS error | `CLIENT_URL` must exactly match the site address, for example `https://yourdomain.com` with no trailing slash. Add the `www` address too if you use it, separated by a comma. |
| The site loads but every action fails | `VITE_API_BASE_URL` is wrong or missing. Fix it and redeploy the frontend. |
| Site shows 403 Forbidden and `public_html` is empty | The frontend has an **Entry file** set. Clear it in the build settings and **Redeploy**. |
| 404 on email links or when refreshing a page such as `/questions/abc` | `public_html/.htaccess` is missing. **Redeploy** the frontend so it is copied from the build. |
| 503 "too many processes" | The plan's process limit was reached. Restart the apps in hPanel. |
| Uploads fail or disappear after a deploy | Check that `AVATAR_UPLOAD_DIR` and `RAG_UPLOAD_DIR` use your real `/home/<username>/…` path. |
| A request stops after about 2 minutes | Hostinger stops requests after 120 seconds; very large PDFs may need to be split. |
| Login works but you are logged out of everything after a few wrong passwords | Check that `TRUST_PROXY=1` is set. |
