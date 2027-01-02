
vr v
vr s 
vr s --dry-run

vr dp -y


vr ref
(refresh nRAG & MCP)

podman kill $(podman ps -q)




# -------------------run
podman-compose up
podman-compose up -d
podman logs -f v10rs
podman restart v10r

# -------------------stop
psv(podman stop v10r)
podman-compose down


# ----------------- Kill
lsof -i :5173
kill 
podman rm -f v10r

# --------------------------build
podman exec -it v10r bun run build
# ---------------------------------- Test
## test everything
podman exec -it v10r bun run validate
## induvidual tests
podman exec -it v10r bun run check
podman exec -it v10r bun run lint
podman exec -it v10r bun run test
podman exec v10r bun run i18n:check-missing


# shows only running containers
podman ps
# shows all containers (running + stopped)
podman ps -a 


# ---------------------------------------- DB
podman exec -it v10r bun run db:push
### neon rag
podman exec -it v10r bun run db:rag-pre
podman exec -it v10r bun run db:rag-post
podman exec v10r bun run db:ingest-docs
### neo4j rag
podman exec -it v10r bun run db:neo4j-setup
---
bun run db:catalog-sync




podman machine info
podman version
podman ps

podman compose down && podman compose up --build -d


--- 

# Just starting/restarting
podman compose up -d

# After editing Containerfile.dev or compose.yaml
podman compose up --build -d


# Telegram
./scripts/tunnel-dev.sh 
cd ~/dev/velociraptor && ./scripts/tunnel-dev.sh 
curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
-H "Content-Type: application/json" \
-d '{"url": "https://abc123.ngrok-free.app/api/telegram/webhook"}'