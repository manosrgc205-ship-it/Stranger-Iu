# Strangers IU

Strangers IU is an original, anonymous, one-to-one, text-only random chat
website. It has the same core idea as other stranger-chat sites — no sign-up,
random matching, Bangla/English language preference, Next, End and Report —
but its code and design were written for this project.

## Features

- Anonymous random one-to-one text chat
- No account, profile, photo, audio or video
- 18+ confirmation and safety rules before chatting
- Bangla, English, or either-language matching
- Live online count
- Typing indicator
- Two-tap **Next** button to prevent accidental disconnects
- **End** and **Report** buttons
- Automatic masking of links, email addresses and phone-number-like text
- Message rate limiting and a maximum message length
- Temporary blocking after repeated reports
- Messages relayed in memory only; this code does not save chat history
- Responsive design for phones and computers

## Technology

- Node.js
- Express
- Socket.IO
- Plain HTML, CSS and JavaScript

## Run it on your computer

You need Node.js 18 or newer.

```bash
cd strangers-iu
npm install
npm start
```

Then open:

```text
http://localhost:3000
```

To test matching, open the site in two different browser windows or tabs,
confirm 18+ in both, and click **Start chatting** in both.

## Deploy it online

### Option 1: Render

1. Upload this project to GitHub.
2. In Render, create a new **Web Service** from the repository.
3. Use these settings:
   - Build command: `npm install`
   - Start command: `npm start`
4. Add an environment variable named `IP_HASH_SALT` with a long random value.
5. Deploy. Render provides the `PORT` automatically.

A `render.yaml` file is included for Render Blueprint deployment.

### Option 2: Railway, Fly.io or another Node host

Use:

```bash
npm install
npm start
```

Set these environment variables on the host:

```text
IP_HASH_SALT=a-long-random-secret
ALLOW_SAME_IP_MATCH=true
```

Your host should provide `PORT` automatically. If it does not, set `PORT`
to the port your host requires.

### Option 3: Your own VPS

Install Node.js, copy the project to the server, run `npm install`, then run
the app with a process manager such as PM2 and put it behind HTTPS with
Nginx or Caddy. HTTPS is essential for a public chat site.

## Project structure

```text
strangers-iu/
├── package.json
├── server.js          # Matching, safety filters and Socket.IO server
├── public/
│   ├── index.html     # Page structure and safety gate
│   ├── styles.css     # Design
│   └── app.js         # Browser chat logic
├── render.yaml        # Optional Render deployment settings
├── .env.example
└── README.md
```

## How matching works

When a user clicks **Start chatting**, the browser sends a `find-partner`
event to the server. If a compatible person is already waiting, the server
pairs them. Otherwise, the user joins an in-memory waiting queue. Messages
are then relayed only between the two paired sockets.

Language matching is simple: `any` matches everyone, while `bn` matches
`bn` or `any`, and `en` matches `en` or `any`.

## Important before a public launch

This is a working starter project, not a complete safety operation. Before
inviting the public, you should add:

1. Reviewed terms of service and a privacy policy for your country.
2. A real moderation and report-review process.
3. Stronger abuse prevention, such as CAPTCHA, IP/device rate limits and
   ban management.
4. Monitoring, backups for server configuration, and an incident plan.
5. Redis or another shared store if you run more than one server instance.
6. A clear process for emergencies and illegal-content reports.
7. Testing with real users, including Bangla text and mobile browsers.

Anonymous chat can attract harassment and unsafe behaviour. Do not launch
publicly until you can moderate it responsibly.

## Customise it

- Change the name and text in `public/index.html`.
- Change colours in the `:root` section of `public/styles.css`.
- Change matching and safety rules in `server.js`.
- Add topics or interests by sending another preference from `public/app.js`
  and checking it in the server's `tryToMatch` function.
