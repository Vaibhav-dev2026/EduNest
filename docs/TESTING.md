# Testing

Run:

```powershell
cd backend
npm test
npm run db:indexes
```

Run the frontend build:

```powershell
cd frontend
npm run build
```

Required verification includes tenant isolation, authentication, OTP, payment signatures, webhook deduplication, LiveKit authorization, storage authorization, AI tenant privacy, responsive UI, and existing CRUD regression.
