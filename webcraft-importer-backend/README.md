# WebCraft Pro — Website Importer API (Local Development)

This is a local proof-of-concept API that uses Playwright to render a public page and extract a limited design reference:
- Page title and meta description
- Headings and section text
- Public image URLs and dimensions
- A sample of common colors and body typography
- A viewport screenshot

It does **not** copy a website's source code, authentication, backend, proprietary scripts, or protected assets. Import only websites you own or have explicit permission to analyze and recreate.

## Requirements
- Node.js 20+
- Windows 10/11
- VS Code

## Install
Open a terminal in this `importer-api` folder:

```powershell
npm install
npx playwright install chromium
```

## Run
```powershell
Copy-Item .env.example .env
npm run dev
```

API health check: http://localhost:4000/api/health

## Test request
Use PowerShell in another terminal:

```powershell
$body = @{
  url = "https://example.com"
  permissionConfirmed = $true
} | ConvertTo-Json

Invoke-RestMethod -Uri "http://localhost:4000/api/analyze" -Method Post -ContentType "application/json" -Body $body
```

The response contains `analysis` and `screenshotDataUrl`.

## Connect frontend
Send a POST request to `http://localhost:4000/api/analyze` with JSON:
```json
{ "url": "https://example.com", "permissionConfirmed": true }
```

For local Vite, `FRONTEND_ORIGIN` defaults to `http://localhost:5173`. If Vite chooses another port, update `.env`.

## Security and production limitations
This starter includes basic URL/DNS checks and re-checks browser requests, but it is not a complete production security boundary. DNS rebinding, unusual IPv6 forms, browser exploits, resource exhaustion, and deployment-specific network controls need further hardening. Run scanning in an isolated, restricted worker/container with outbound network controls, strict timeouts, concurrency/rate limits, file-size limits, and logging before production.
The API is local only and is not deployed. Hostinger deployment must be tested against the exact hosting plan and its Node.js/Chromium support. Never expose this service publicly without authentication, quotas, and security review.
