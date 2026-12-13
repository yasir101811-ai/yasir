FROM node:24-slim

WORKDIR /app

COPY requirements-nawa.txt ./

# Install the pinned, CPU-only Urdu TTS runtime in an isolated Python environment.
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-venv git libgomp1 ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && python3 -m venv /opt/nawa-venv \
    && /opt/nawa-venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/nawa-venv/bin/pip install --no-cache-dir -r /app/requirements-nawa.txt

COPY package.json bun.lock ./
RUN npm install --no-audit --no-fund --legacy-peer-deps

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV DASTAAN_DATA_DIR=/app/data
ENV NAWA_PYTHON=/opt/nawa-venv/bin/python
ENV HF_HOME=/app/data/huggingface
EXPOSE 3000

RUN mkdir -p /app/data && chown -R node:node /app
USER node

CMD ["npm", "start"]
