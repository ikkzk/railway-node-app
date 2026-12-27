# railway-node-app

Node web app: `/` returns `ok`, `/ws` is VLESS over WebSocket, `/sub` returns a base64 subscription.

Environment variables (set in Railway, never commit secrets):
- `UUID` — VLESS user UUID
- `NODE_US` — public domain of the US West service
- `NODE_SG` — public domain of the Southeast Asia service
- `PORT` — provided by Railway (target port 8080)
