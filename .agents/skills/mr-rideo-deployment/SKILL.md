---
name: mr-rideo-deployment
description: Fast-track instructions for direct SSH deployment of the mr-rideo backend and services to production server (222.167.207.239).
---

# `mr-rideo-deployment` Skill

Use this skill when deploying updates directly to the production server (`222.167.207.239`) via SSH, bypassing GitHub Actions CI/CD.

## Environment & Server Details
- **Production Host**: `root@222.167.207.239`
- **Application Path**: `/opt/mr-rideo/`
- **Containers**: `mrrideo-postgres` (5433), `mrrideo-redis` (6379), `mrrideo-backend` (8080 internal), `mrrideo-nginx` (80/443 public).

## Standard Deployment Fast Path

### Step 1: Local Compilation
Run from the workspace root:
```bash
# 1. Compile backend TypeScript dist
cd backend && npm run build

# 2. Compile Linux amd64 Go matching engine binary
cd matching-engine && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o matching-engine main.go && cd ..
```

### Step 2: Synchronize Workspace Artifacts to VPS
Use exact `rsync` without trailing slashes on source directories so `dist` and `src` directories are properly created inside Docker context:
```bash
rsync -avz dist src Dockerfile package*.json prisma root@222.167.207.239:/opt/mr-rideo/backend/
```

### Step 3: Rebuild & Restart Production Containers
```bash
ssh root@222.167.207.239 "cd /opt/mr-rideo && docker compose build backend && docker stop mrrideo-backend || true && docker rm -f mrrideo-backend || true && docker compose up -d backend"
```

### Step 4: Admin Web Panel Deployment (Vercel)
The Admin Web Dashboard (`apps/admin`) is hosted on Vercel (`admin-eta-lilac-74.vercel.app`).
Whenever admin UI or API client changes are made:
```bash
# 1. Build Admin Web App
cd apps/admin && npm run build

# 2. Deploy directly to Vercel Production
npx vercel --prod

# 3. Push git commit to trigger GitHub-Vercel CI integration
git push origin master
```

## Known Gotchas & Troubleshooting Protocols

1. **Docker Hub TLS Handshake Timeouts**:
   - If the VPS times out pulling base images from Docker Hub, transfer the local `node:20-alpine` image over SSH:
     ```bash
     docker save node:20-alpine | ssh root@222.167.207.239 "docker load"
     ```

2. **Prisma Engine Initialization**:
   - `backend/Dockerfile` MUST use `FROM node:20-alpine` and run `npx prisma generate` without setting `PRISMA_QUERY_ENGINE_LIBRARY=""` or path overrides, as empty string overrides cause Prisma runtime `require('')` crashes.

3. **PostgreSQL Authentication Mismatch (`P1000`)**:
   - If `mrrideo-backend` reports `P1000 Authentication Failed`, align the PostgreSQL user password inside the container to match `.env`:
     ```bash
     ssh root@222.167.207.239 "docker exec -t mrrideo-postgres psql -U mrrideo -d mrrideo -c \"ALTER USER mrrideo WITH PASSWORD 'generate_a_secure_password_here_for_prod';\""
     ```

4. **Production Verification**:
   - Check public HTTPS health endpoint:
     ```bash
     ssh root@222.167.207.239 "curl -k -i https://localhost/health"
     ```
   - Check deep component health endpoint:
     ```bash
     ssh root@222.167.207.239 "curl -k -i https://localhost/health/deep"
     ```
