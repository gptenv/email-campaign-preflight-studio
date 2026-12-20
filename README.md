# Email Campaign Preflight Studio

Inspect supplied email HTML and text, compare campaign variants and prepare release evidence. Available as an MCP server and a small browser interface.

- [Live service](https://email-campaign-preflight-studio.pages.dev/)
- [MCP endpoint](https://email-campaign-preflight-studio.pages.dev/mcp)
- Eight tools cover markup, links, personalization, image attributes, variant comparison, UTM suggestions, previews and payment options.
- Free previews accept two campaigns. The paid report endpoint accepts up to 20 campaigns within the 256 KiB request limit. The price is US$3 per request.

## Use

Connect an HTTP MCP client to the endpoint above. Supply a campaign with `name`, `subject`, `html` and `text` strings. Send a JSON object with a `campaigns` array to `POST /v1/preview` or `POST /v1/campaign-report`. The latter uses x402 USDC on Base. `GET /payments` lists payment options. Manual payments require arranging delivery. Stripe checkout is available only when the operator configures the Stripe secret.

The service examines submitted content. It does not fetch links, send email, verify deliverability, establish legal compliance or render in email clients. Do not submit confidential recipient data.

## Development

Use Node.js 22 or newer. Run `npm ci`, `npm test` and `npm run build:pages`. The build produces a Cloudflare Pages advanced-mode module in `pages/_worker.js`. Deploy with the Cloudflare CLI and the account environment variables described in `scripts/deploy-pages.py`. Enable the `nodejs_compat` compatibility flag. No paid bindings are required. Requests remain subject to account quotas and usage charges.

The repository is MIT licensed. The registry manifest is in `server.json`.
