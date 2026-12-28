# Deployment

Set `REACT_APP_API_URL` in the frontend build environment.

Set backend `PORT`, `MONGODB_URI`, `DB_NAME`, `JWT_SECRET`, and `CORS_ORIGINS`, plus only the external variables for enabled integrations.

Never commit `.env`, database dumps, private uploads, or secrets.
