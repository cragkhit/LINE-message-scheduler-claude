# LINE Message Scheduler

A web application to schedule and send messages to LINE friends and chat groups via the LINE Messaging API.

## Features

- **Send messages** to any LINE user, group, or room
- **Schedule messages** for future delivery
- **Contacts manager** — save LINE IDs with friendly names
- **Dashboard** with live stats (pending / sent / failed counts)
- **Send now** option to deliver immediately
- Automatic retry on failure — up to 3 attempts with exponential backoff (5 / 10 / 20 min); permanently failed messages are flagged in the dashboard
- API key protection (`ADMIN_API_KEY`) to prevent unauthorized use on public deployments

## Setup

### 1. Create a LINE Messaging API Channel

1. Go to the [LINE Developers Console](https://developers.line.biz/console/)
2. Create a new **Provider** (or use an existing one)
3. Create a **Messaging API** channel
4. Under **Messaging API** tab, issue a **Channel Access Token**

### 2. Configure the app

```bash
cp .env.example .env
# Edit .env and paste your Channel Access Token
```

### 3. Install & run

```bash
npm install
npm start
# Visit http://localhost:3000
```

For development with auto-reload:

```bash
npm run dev
```

## Free Deployment

### Option A — Railway (recommended, persistent data)

1. Push this repo to GitHub
2. Go to [railway.app](https://railway.app) → **New Project** → **Deploy from GitHub repo**
3. Select this repository
4. Click **Variables** → add `LINE_CHANNEL_ACCESS_TOKEN`
5. Railway auto-detects Node.js and deploys — you get a public URL instantly

Railway gives $5 free credit/month (enough for a low-traffic app). Data persists across redeploys.

### Option B — Render (free tier, data resets on redeploy)

1. Push this repo to GitHub
2. Go to [render.com](https://render.com) → **New** → **Web Service** → connect your repo
3. Render auto-reads `render.yaml` — just click **Create Web Service**
4. Under **Environment**, add `LINE_CHANNEL_ACCESS_TOKEN`
5. Deploy — you get a `*.onrender.com` URL

> **Note:** Render's free tier uses an ephemeral filesystem. The SQLite database resets whenever the service redeploys. Contacts and message history will be lost on each deploy. Fine for demos; use Railway for persistence.

### Option C — Fly.io (free, SQLite persists via volume)

```bash
# Install flyctl: https://fly.io/docs/hands-on/install-flyctl/
fly auth signup
fly launch          # auto-detects Node.js, creates fly.toml
fly volumes create data --size 1   # persistent 1 GB volume
# Edit fly.toml to mount /data, then set DB path in .env: DB_PATH=/data/scheduler.db
fly secrets set LINE_CHANNEL_ACCESS_TOKEN=your_token
fly deploy
```

---

## How to find LINE IDs

| Type | How to get the ID |
|------|-------------------|
| **User** | Have the user send a message to your bot; capture `userId` from the webhook event |
| **Group** | Add your bot to the group; capture `groupId` from any group webhook event |
| **Room** | Add your bot to the room; capture `roomId` from any room webhook event |

> **Tip:** Use the LINE Messaging API webhook to log incoming events and grab recipient IDs.

## Architecture

```
server.js          — Express entry point
src/
  db.js            — SQLite schema & queries (better-sqlite3)
  lineClient.js    — LINE Messaging API wrapper (@line/bot-sdk)
  scheduler.js     — node-cron job (runs every minute)
  routes/
    messages.js    — /api/messages CRUD
    contacts.js    — /api/contacts CRUD
public/
  index.html       — Single-page UI
  css/style.css
  js/app.js
```

## API Reference

### Contacts
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/contacts` | List all contacts |
| POST | `/api/contacts` | Create contact `{ name, line_id, type }` |
| PUT | `/api/contacts/:id` | Update contact |
| DELETE | `/api/contacts/:id` | Delete contact |

### Messages
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/messages` | List all messages |
| POST | `/api/messages` | Schedule/send message |
| PATCH | `/api/messages/:id/cancel` | Cancel pending message |
| DELETE | `/api/messages/:id` | Delete message record |

**POST `/api/messages` body:**
```json
{
  "recipient_id": "U1234...",
  "recipient_name": "John",
  "recipient_type": "user",
  "message": "Hello!",
  "scheduled_at": "2025-12-25T09:00:00.000Z",
  "send_now": false
}
```
