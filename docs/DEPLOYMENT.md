# Deployment

## Render backend

Configure the Render web service to use this repository's `backend` directory as its
root directory, `npm install` as the build command, and `npm start` as the start
command. Render supplies `PORT`.

Add these environment variables in the Render service dashboard:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `JWT_SECRET` | A newly generated, private random value (at least 32 random bytes) |
| `MONGODB_URI` | The MongoDB Atlas connection string; allow Render's outbound IPs or configure Atlas network access appropriately |
| `DB_NAME` | The production database name |
| `CORS_ORIGINS` | Exact Vercel origin(s), comma-separated, with no trailing slash |

Generate a secret locally with Node.js, then paste it directly into Render's
`JWT_SECRET` field. Do not send it in chat or commit it:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Changing `JWT_SECRET` invalidates existing login tokens, so keep the same value
for routine deployments. Set the variable before deploying; the backend
intentionally refuses to start in production without it.

The root `GET /` route can be used as the service health check. After saving
environment changes, trigger a deploy/restart in Render and confirm the health
check succeeds before testing login.

Optional integrations require their own private Render variables:

- Email: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`
- Razorpay payments/subscriptions: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`,
  `RAZORPAY_WEBHOOK_SECRET`
- Live classrooms: `LIVEKIT_URL` (a `wss://` URL), `LIVEKIT_API_KEY`,
  `LIVEKIT_API_SECRET`
- Profile image uploads: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
  `CLOUDINARY_API_SECRET`
- AI responses: `AI_API_KEY`, `AI_API_URL` (HTTPS), `AI_MODEL`

Leave integrations unconfigured if they are not in use. Their UI/API surfaces
report that the provider is unavailable instead of using fake credentials.

## Vercel frontend

Set the Vercel project root directory to `frontend`, use `npm run build` as the
build command, and `build` as the output directory. Set
`REACT_APP_API_URL` to the public Render backend URL (no trailing slash), then
redeploy so the API URL is embedded in the frontend bundle.
Use Node 24 or Node 22.22+ for the frontend build to satisfy the declared engine
requirement of a LiveKit browser dependency.

Add the same exact Vercel origin to Render's `CORS_ORIGINS` (include any
custom-domain origin you use). A Vercel environment variable change requires a
new frontend deployment; a Render environment variable change requires a
backend restart/deploy.

## Post-deploy checks

1. Open the Render `GET /` health endpoint.
2. Load the Vercel site and verify login/signup requests reach Render without a
   browser CORS error.
3. Test one institute-scoped read and write with test data.
4. Test configured provider flows only with provider test credentials.

Never commit `.env` files, database dumps, private uploads, provider credentials,
or generated secrets.
