# Production all-in-one container for tldr; (Hugging Face Spaces / Docker):
# Manim CE (native CLI, Cairo, Pango, PyAV) + Node 22 + Next.js + Remotion MP4 Export
FROM manimcommunity/manim:stable

USER root

# Install Node.js 22 + Chromium runtime libraries required by Remotion headless renderer
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    gnupg \
    ffmpeg \
    fonts-dejavu-core \
    libnss3 \
    libatk1.0-0 \
    libatk-bridge2.0-0 \
    libcups2 \
    libdrm2 \
    libxkbcommon0 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libgbm1 \
    libasound2 \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Node dependencies cleanly
COPY package.json package-lock.json ./
RUN npm ci

# Copy application source
COPY . .

# Build Next.js production bundle
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Ensure runtime writable directories for Hugging Face Spaces non-root user (UID 1000)
RUN mkdir -p /app/data/projects /tmp/remotion-cache \
    && chmod -R 777 /app/data /tmp/remotion-cache

# Hugging Face Spaces default port is 7860; full 1080p Manim quality enabled on 16GB RAM
ENV NODE_ENV=production
ENV PORT=7860
ENV HOSTNAME=0.0.0.0
ENV MANIM_QUALITY=h
ENV MANIM_CONCURRENCY=2

EXPOSE 7860

CMD ["npm", "run", "start"]
