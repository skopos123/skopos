# Skopos

A Substack-style publishing and discussion site with four case files: **Economics, Politics, History and Philosophy**.

- **Accounts:** sign up, log in and out, profile pages, avatar and bio, password change
- **Articles:** rich-text editor (headings, quotes, lists, links, inline images), cover images, drafts, publish/unpublish, edit, delete
- **Comments:** threaded replies. Commenters can delete their own comments, and authors can remove comments on their articles.
- **Chat:** real-time rooms for each case file plus a general Lounge, with live presence, typing indicators and saved history. Pasting an article link turns it into a preview card.
- **Reading:** likes, bookmarks (the Library), search, Latest and Most-liked sorting, Up Next and Recommended panels
- **Landing:** the lamp-lit study from the design flickers on and then dissolves into the case-file corkboard. Phones get a stacked card layout instead.

Stack: Node.js, Express, EJS templates, SQLite (better-sqlite3), Socket.IO. There's no build step.

---

## Run it on your computer

You need **Node.js 22** (the "LTS" download) (https://nodejs.org).

```bash
cd skopos
npm install
npm run seed      # optional: adds sample writers, articles and chat
npm start
```

Open **http://localhost:3000**.

Sample login after seeding: **demo** / **skopos-demo**. The other sample writers use the same password.

`npm run dev` restarts the server automatically when you edit files.
`npm run seed -- --force` wipes the database and reseeds it.

---

## Configuration

Set these as environment variables (see `.env.example`):

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `NODE_ENV` | – | Set to `production` when live. Login cookies are then HTTPS-only. |
| `DATA_DIR` | `./data` | Where the SQLite database file lives |
| `UPLOAD_DIR` | `./uploads` | Where uploaded images are stored |
| `INSTAGRAM_URL` | instagram.com | Link for the Instagram icon in the sidebar |

---

## Putting it online (Railway, step by step)

Skopos needs a host that keeps a server running all the time and gives it a **disk** for the database and uploaded images. Railway does both and needs no command line.

1. **Put the code on GitHub.** Make a free account at github.com, then click **New repository**, name it `skopos` and create it. On the empty repository page, click **uploading an existing file**. Drag in everything *inside* the `skopos` folder (not the folder itself), then click **Commit changes**.
2. **Create the app.** Go to railway.com and sign in with GitHub. Click **New Project**, then **Deploy from GitHub repo**, and pick `skopos`. Railway sees that it's a Node.js app and starts building it.
3. **Give it a disk.** In the project, right-click the service (or use the command palette) and **Add Volume**. Set the mount path to `/data`.
4. **Set the variables.** Open the service's **Variables** tab and add:
   - `DATA_DIR` = `/data/db` (already the default in the Dockerfile; set it anyway)
   - `UPLOAD_DIR` = `/data/uploads` (same)
   - `NODE_ENV` = `production`
   - `SEED_SAMPLE` = `true` (optional: fills the empty site with the sample articles on first start; delete it later)
   - `INSTAGRAM_URL` = your Instagram link
   - `ADMIN_USERNAMES` (or `ADMIN_USERNAME`) = your Skopos username, for example `Ishastri`. **Sign up on the site with that username first**, then add the variable, so no one else can claim the name. That account becomes the site editor. List several editors with commas.
5. **Get the address.** In **Settings → Networking**, click **Generate Domain**. You'll get an address like `skopos-production.up.railway.app`. That's your live site. People can sign up with email and password, write, comment and chat.
6. **Your own domain (optional).** Buy one, such as `skopos.in`, from any registrar. In Railway, choose **Settings → Networking → Custom Domain**, then add the record it shows you at your registrar.

**Editing articles:** writers edit their own pieces from the **Edit** button on the article, or from **Create → Your articles & drafts**. Site editors (see `ADMIN_USERNAMES`) get **Create → Manage articles → All articles**, with Edit, Unpublish and Delete on every piece, the sample articles included.

**The Editor's desk** (`/desk`, also **Create → Editor's desk**, the profile menu, and a red button on your own profile) is a private page that only editors can see. Everyone else gets "page not found". It has six tabs:
- **Members:** everyone who joined, with email and join date. **Remove** deletes a member and everything they posted. Editors can't be removed here.
- **Articles:** every article and draft, with Edit, Publish/Unpublish and Delete.
- **Comments** and **Chat:** read and delete anything. Deleted chat messages vanish live.
- **Images:** every upload, with where it is used. Deleting one also removes it from those pages.
- **Backup:** downloads one zip of the database plus every image. Railway's Hobby plan has no automatic backups, so download one every week or so and keep it somewhere safe. It contains members' emails, so keep it private.

**Changing the editor:** usernames can't be renamed. Create the new account, then change the `ADMIN_USERNAMES` value in Railway to the new username.

**Keep your data safe:** the service must have a **Volume** mounted at `/data`. Without one, every update wipes all accounts and articles. You can check under **Variables → variables added by Railway**: `RAILWAY_VOLUME_MOUNT_PATH` should be `/data`.

**Your domain (GoDaddy):** in Railway, choose **Settings → Networking → Custom Domain** and add `www.theskopospost.com`. Railway shows a CNAME and a TXT record. In GoDaddy, open **DNS** for theskopospost.com, edit the existing `www` CNAME to Railway's value, and add the TXT record exactly as shown. Then use GoDaddy's **Forwarding** to send `theskopospost.com` to `https://www.theskopospost.com`. Changes can take from a few minutes to a few hours to appear.

**If the deploy fails:** open the failed deployment and read **Build Logs** and **Deploy Logs**. Check that `package.json` sits at the top of your GitHub repository, not inside a `skopos` folder. If it's inside one, set **Settings → Root Directory** to `/skopos` in Railway.

**Updating the site later:** upload the changed files to the same GitHub repository and Railway redeploys by itself. Your users and articles stay on the disk.

**Other hosts:** Render works too, but it needs a paid web service, because free services there can't have a disk. Any VPS works as well. Serverless hosts like Vercel and Netlify **won't work**, because chat needs a live connection and the database needs a disk.

**Back up** now and then from **Editor's desk → Backup**. `/data` holds everything your users create.

---

## Where things are

```
server.js               app setup, security headers, error pages
src/db.js               database schema (tables are created automatically)
src/topics.js           the four case files and the chat rooms  ← rename or add topics here
src/auth.js             sessions, password hashing, CSRF check
src/routes/pages.js     landing, feeds, archive, search, library, profiles
src/routes/articles.js  reading, writing, likes, bookmarks, comments, uploads
src/routes/account.js   sign up, log in, settings
src/routes/desk.js      the Editor's desk (editors only) and the backup download
src/chat.js             chat rooms (Socket.IO)
views/                  EJS templates (partials/ holds the sidebar, right rail, cards)
public/css/style.css    all styling. Colours and fonts are CSS variables at the top.
public/js/              landing animation, editor and toggles, chat client
public/img/             background art taken from your design video
scripts/seed.js         sample content
```

**Moving the case-file hotspots:** the clickable areas on the corkboard are percentages at the top of `views/landing.ejs`. If you swap in new board art, adjust those four rectangles.

---

## Security notes

- Passwords are hashed with bcrypt. Sessions use random tokens, and only their hashes are stored in the database.
- Article HTML is sanitised on the server, so scripts, iframes and event handlers are stripped.
- Requests that change data are rejected when they come from another site.
- Uploads are limited to JPG, PNG, WEBP and GIF images up to 5 MB.
- Login and signup are rate-limited.

## Not built yet (good next steps)

- Email verification and "forgot password" (needs an email provider such as Resend or Postmark)
- Email newsletters and paid subscriptions, Substack's other half (Stripe plus an email provider)
- Following writers and a personalised home feed

---

Fonts (Playfair Display, Josefin Sans, Lora, Special Elite) are self-hosted under the SIL Open Font License.
