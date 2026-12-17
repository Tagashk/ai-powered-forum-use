# Deploying to Railway and Vercel

- **Railway** hosts the MySQL database and the backend (`backend/`).
- **Vercel** hosts the frontend (`frontend/vite-project/`).

Both deploy from the GitHub repository and redeploy on every push to `main`.

## 1. Railway: database

1. Create a project at [railway.com](https://railway.com) and choose **Deploy MySQL**.
2. Open the MySQL service → **Variables**. Note `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD` and `MYSQLDATABASE`.
3. Load the schema **once**. In the MySQL service, open **Connect → Public network** and use the host and port shown there:

   ```bash
   mysql -h <public-host> -P <public-port> -u root -p <MYSQLDATABASE> < backend/db/schema.sql
   ```

   With MAMP, the `mysql` command is `/Applications/MAMP/Library/bin/mysql80/bin/mysql`.

> **Warning:** `schema.sql` drops every table before creating it. Never run it again on a database that holds real data.

## 2. Railway: backend

1. In the same project, choose **New → GitHub Repo** and select this repository.
2. Service **Settings**:
   - **Root Directory:** `/backend`
   - **Start Command:** `npm start` (detected automatically)
   - **Healthcheck Path:** `/health`
   - **Networking → Generate Domain** to get a public URL such as `https://<name>.up.railway.app`.
3. **Volume:** right-click the service → **Attach Volume**, mount path `/app/uploads`. Avatars and RAG documents are stored there. Without a volume they are lost on every redeploy.
4. **Variables:**

   | Variable | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `TRUST_PROXY` | `1` |
   | `DB_HOST` | `${{MySQL.MYSQLHOST}}` |
   | `DB_PORT` | `${{MySQL.MYSQLPORT}}` |
   | `DB_USER` | `${{MySQL.MYSQLUSER}}` |
   | `DB_PASS` | `${{MySQL.MYSQLPASSWORD}}` |
   | `DB_NAME` | `${{MySQL.MYSQLDATABASE}}` |
   | `JWT_SECRET` | a new random value: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `GEMINI_API_KEY` | your Gemini key |
   | `CLIENT_URL` | the Vercel URL, e.g. `https://<name>.vercel.app` (no trailing slash) |
   | `FRONTEND_URL` | the same Vercel URL |
   | `BREVO_API_KEY`, `MAIL_FROM_EMAIL`, `MAIL_FROM_NAME` | optional; needed for verification and password-reset emails |

   The `${{MySQL.…}}` values reference the database service over Railway's private network. If your database service has a different name, use that name instead of `MySQL`.

   `CLIENT_URL` is required in production: the backend refuses to start without it. Set it to a placeholder such as `https://example.com` until the Vercel URL exists, then update it.

5. Deploy, then open `https://<backend-domain>/health`. It should return `{"status":"ok", ...}`.

## 3. Vercel: frontend

1. At [vercel.com](https://vercel.com), choose **Add New → Project** and import this repository.
2. **Root Directory:** `frontend/vite-project`. The framework, build command and output folder come from `vercel.json`.
3. **Environment Variables:** `VITE_API_BASE_URL` = the Railway backend URL, e.g. `https://<name>.up.railway.app` (no trailing slash).
   Vite bakes this into the build, so **redeploy** after changing it.
4. Deploy. `vercel.json` rewrites every route to `index.html`, so refreshing a page such as `/questions/abc` works.

## 4. Connect the two

1. In Railway, set `CLIENT_URL` and `FRONTEND_URL` to the Vercel URL. The backend restarts automatically.
2. Open the Vercel URL and test: register, log in, post a question, answer, upload an avatar, and upload a RAG document.

## Notes

- Run **one** backend instance: login, chat and report rate limits are kept in memory.
- Never commit `.env` files. Set all secrets in the Railway and Vercel dashboards.
- Database changes after launch: apply new files from `backend/db/migrations/` by hand. Do not rerun `schema.sql`.
