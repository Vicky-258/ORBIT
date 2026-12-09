import { spawn } from 'child_process';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');

function forwardToBackend(method, urlPath, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const fwdHeaders = {
      'Content-Type': headers['content-type'] || 'application/json',
    };
    if (headers.authorization) {
      fwdHeaders.Authorization = headers.authorization;
    }
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: 8000,
        path: urlPath,
        method,
        headers: fwdHeaders,
        timeout: 60000,
      },
      (resp) => {
        const chunks = [];
        resp.on('data', (c) => chunks.push(c));
        resp.on('end', () => {
          resolve({
            status: resp.statusCode || 200,
            contentType: resp.headers['content-type'] || 'application/json',
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('Backend request timed out'));
    });
    if (bodyStr) {
      req.write(bodyStr);
    }
    req.end();
  });
}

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

          // 1. First attempt: Forward directly to live FastAPI backend on 127.0.0.1:8000 (bypasses HTTP_PROXY)
          try {
            const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
            const backendRes = await forwardToBackend(
              req.method,
              req.url,
              req.headers,
              hasBody ? (body || '{}') : ''
            );
            res.setHeader('Content-Type', backendRes.contentType);
            res.statusCode = backendRes.status;
            res.end(backendRes.text);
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
