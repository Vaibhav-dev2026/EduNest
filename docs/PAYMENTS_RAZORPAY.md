# Razorpay Payments

Student fee orders use server-calculated outstanding balances and genuine Razorpay order creation. Browser success is not enough to mark a fee paid.

Configure `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`.

Payment signatures and webhooks are verified server-side. Webhook deliveries are deduplicated. The fee balance is reconciled once. Student tuition and institute subscriptions remain separate flows.
