"""Deploy the built module to the existing Pages production project.

Requires the Cloudflare CLI and CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID
in the environment. Run npm run build:pages first.
"""
import os
import subprocess
from pathlib import Path

worker = Path(__file__).resolve().parents[1] / "pages" / "_worker.js"
if not worker.is_file():
    raise SystemExit("Build pages/_worker.js first.")
if not all(os.environ.get(k) for k in ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID")):
    raise SystemExit("Cloudflare authentication and account ID are required.")
subprocess.run([
    "cf", "pages", "deployments", "create", "email-campaign-preflight-studio",
    "--branch", "main", "--manifest", "{}", "--worker-js", str(worker),
], check=True)
