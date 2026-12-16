FROM node:22-slim
WORKDIR /app
# build tools, in case the SQLite module has to compile on this machine
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
# Keep the database and uploads on the volume mounted at /data (add it in Railway's dashboard)
ENV NODE_ENV=production DATA_DIR=/data/db UPLOAD_DIR=/data/uploads
EXPOSE 3000
CMD ["node", "server.js"]
