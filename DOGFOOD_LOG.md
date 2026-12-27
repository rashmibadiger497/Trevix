# Trevix dogfooding log

Run against development by default. Use an API key scoped to the selected environment. The traffic generator defaults to 36 hours, one request cycle per minute, and sends normal route requests plus OTLP traces with occasional slow, N+1, and HTTP 500 spans.

## Start a 24–48 hour run

In PowerShell, set the scoped key and environment, then start Trevix with opt-in self-instrumentation:
Stop any existing Trevix process using port 3000 first; this command starts the server on that port.

```powershell
$env:TREVIX_API_KEY = "<development ingestion key>"
$env:TREVIX_ENVIRONMENT = "development"
$env:OTEL_SERVICE_NAME = "trevix-self"
pnpm dogfood:start
```

In a second terminal, use the same key and environment and start the traffic generator. The default is 36 hours; choose 24 or 48 explicitly if preferred.

```powershell
$env:TREVIX_API_KEY = "<development ingestion key>"
$env:TREVIX_ENVIRONMENT = "development"
$env:DOGFOOD_DURATION_HOURS = "36"
$env:DOGFOOD_INTERVAL_SECONDS = "60"
pnpm dogfood:traffic
```

Stop either process with Ctrl+C. The traffic generator prints request, error-trace, failure, non-2xx, and accepted-trace counts. Production traffic requires the explicit `DOGFOOD_ALLOW_PRODUCTION=true` opt-in.

| Timestamp | Env | What I was trying to do | Friction / Noise | Candidate fix |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |

