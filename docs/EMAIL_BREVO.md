# Brevo Email

Brevo integration is backend-only and uses a durable `emailOutbox` collection.

Configure `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, and `BREVO_SENDER_NAME`.

The outbox retries temporary failures and records provider status. It remains disabled until a verified sender and API key are configured.
