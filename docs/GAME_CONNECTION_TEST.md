# Game HTTPS Connection Test

A deliberately bounded connection test for the public CAMPUS BEYOND BELL game site.

- Fixed target: https://sadra915.github.io/Sad2/
- Transport: HTTPS over TCP port 443
- Sends ordinary GET requests concurrently.
- Pauses each received response briefly (1–5 seconds) before consuming its body, allowing the response socket to remain occupied where the server permits keep-alive.
- Produces JSON and CSV reports with HTTP status, latency, held time, and bytes read.

## GitHub Actions

Open **Actions → Game HTTPS Connection Test → Run workflow**. Confirm ownership and set:
- Total requests: 1–50
- Simultaneous workers: 1–10
- Hold duration: 1–5 seconds
- Minimum start interval: 0–1000 ms
- Request timeout: 500–10000 ms

The target is intentionally fixed to the project's own GitHub Pages site; arbitrary hosts and ports are not accepted. The server may close a connection earlier, so the hold setting is a client-side target, not a guarantee that the remote server keeps every socket open.

Use modest settings first. GitHub-hosted runner results measure the route from the runner to GitHub Pages, not from a player's device.
