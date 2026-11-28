import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

function runPythonBackend(method, endpoint, bodyData) {
  return new Promise((resolve, reject) => {
    const pythonScript = `
import sys, json
from orbit.api.app import app
from fastapi.testclient import TestClient

client = TestClient(app)
method = sys.argv[1].upper()
endpoint = sys.argv[2]
payload = json.loads(sys.argv[3]) if len(sys.argv) > 3 and sys.argv[3] else {}

if method in ('POST', 'PUT', 'PATCH'):
    res = client.request(method, endpoint, json=payload)
else:
    res = client.request(method, endpoint)
print(res.text)
`;

    const proc = spawn(path.join(PROJECT_ROOT, '.venv/bin/python'), [
      '-c', pythonScript, method, endpoint, JSON.stringify(bodyData || {})
    ], {
      cwd: PROJECT_ROOT,
      env: { ...process.env, PYTHONPATH: PROJECT_ROOT }
    });

    let stdout = '';
    let stderr = '';

    proc.stdout.on('data', data => stdout += data);
    proc.stderr.on('data', data => stderr += data);

    proc.on('close', code => {
      if (code !== 0) {
        console.error("Python bridge error (code " + code + "):", stderr);
        return reject(new Error(stderr || "Python execution failed"));
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        resolve(stdout);
      }
    });
  });
}

export default function orbitApiPlugin() {
  return {
    name: 'vite-plugin-orbit-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) {
          return next();
        }

        let body = '';
        req.on('data', chunk => body += chunk);
        req.on('end', async () => {
          let parsedBody = {};
          if (body) {
            try { parsedBody = JSON.parse(body); } catch (e) {}
          }

          // 1. First attempt: Forward to live FastAPI backend on port 8000
          try {
            const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
            const backendRes = await fetch(`http://127.0.0.1:8000${req.url}`, {
              method: req.method,
              headers: { 'Content-Type': 'application/json' },
              body: hasBody ? (body || '{}') : undefined,
              signal: AbortSignal.timeout(60000),
            });
            const text = await backendRes.text();
            res.setHeader('Content-Type', backendRes.headers.get('content-type') || 'application/json');
            res.statusCode = backendRes.status;
            res.end(text);
            return;
          } catch (forwardErr) {
            // Port 8000 unreachable, fall through to in-process python runner
          }

          // 2. Fallback: Run Python backend process directly
          try {
            const data = await runPythonBackend(req.method, req.url, parsedBody);
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 200;
            res.end(typeof data === 'string' ? data : JSON.stringify(data));
          } catch (err) {
            console.error("Orbit API Error:", err);
            res.setHeader('Content-Type', 'application/json');
            res.statusCode = 500;
            res.end(JSON.stringify({ error: err.message }));
          }
        });
      });
    }
  };
}
