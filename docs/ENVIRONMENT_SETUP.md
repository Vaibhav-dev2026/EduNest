# Environment Setup

Backend:

```powershell
cd backend
Copy-Item .env.example .env
npm install
npm start
```

Frontend:

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm start
```

Production secrets must be supplied through the deployment platform. Do not reuse development secrets.
