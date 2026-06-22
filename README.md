# Video Collab

The project now includes the Phase 1 secure backend and the Phase 2 React
conferencing client for a four-person, peer-to-peer video collaboration
prototype. It is separate from the `socialmini` repository.

## Requirements

- Node.js 24 LTS
- MongoDB 7 or newer
- A browser frontend served from an explicitly allowed origin
- HTTPS termination in production

## Setup

```bash
cd /home/dhanush/video-collab
nvm use
cd backend
cp .env.example .env
npm install
npm run dev
```

In a second terminal:

```bash
cd /home/dhanush/video-collab
nvm use
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Vite proxies REST and Socket.io traffic to the
backend on port `4000`, preserving the exact browser origin required by the
backend allowlist.

Generate four independent random secrets of at least 32 characters before
starting the server. Production startup rejects insecure cookies, HTTP client
origins, wildcard origins, reused secrets, and malformed configuration.

## Environment

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string |
| `CLIENT_ORIGINS` | Comma-separated exact frontend origins |
| `ACCESS_TOKEN_SECRET` | Access JWT signing secret |
| `REFRESH_TOKEN_SECRET` | Refresh JWT signing secret |
| `CSRF_SECRET` | Double-submit CSRF signing secret |
| `AUDIT_IP_SECRET` | HMAC secret used to pseudonymize IP addresses |
| `COOKIE_SECURE` | Must be `true` in production |
| `TRUST_PROXY` | Number of trusted reverse-proxy hops |
| `ACCESS_TOKEN_TTL` | Access JWT lifetime, default `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | Refresh-session lifetime, default `7` |

The frontend must first call `GET /api/auth/csrf` with credentials enabled,
then send the returned token in `X-CSRF-Token` for every mutating REST request.
Authentication cookies are HttpOnly, host-only, and `SameSite=Strict`.

## API

- `GET /api/health/live`
- `GET /api/health/ready`
- `GET /api/auth/csrf`
- `POST /api/auth/signup`
- `POST /api/auth/login`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/auth/logout-all`
- `GET /api/users/me`
- `PATCH /api/users/me`

Socket.io reads the access cookie during its credentialed handshake. Supported
events are `create-room`, `join-room`, `leave-room`, `video-offer`,
`video-answer`, and `new-ice-candidate`. Every client event accepts an
acknowledgement callback and returns `{ ok: true, ... }` or a structured error.

## Phase 2 Client

- Animated login, signup, dashboard, and conference routes
- Responsive one-to-four participant video grid
- Native WebRTC mesh with one `RTCPeerConnection` per remote participant
- Camera, microphone, screen sharing, and graceful leave controls
- Screen sharing through `RTCRtpSender.replaceTrack()` to avoid renegotiation
  when a camera sender already exists
- Socket.io connection recovery, participant reconnection states, ICE queuing,
  and access-session renewal
- Reduced-motion support, keyboard focus states, tooltips, and media permission
  recovery

`VITE_ICE_SERVERS` accepts a JSON array of `RTCIceServer` objects. The default
public STUN servers are suitable only for prototype testing. Production needs
an authenticated TURN service for users behind restrictive NAT or firewalls.

## Verification

```bash
cd /home/dhanush/video-collab
nvm use
cd backend
npm test
npm audit

cd ../frontend
npm test
npm run lint
npm run build
npm audit
```

Tests start an isolated in-memory MongoDB and cover authentication, CSRF,
refresh rotation and replay detection, account lockout, profile restrictions,
room capacity, duplicate-account prevention, reconnection, and targeted
signaling.
