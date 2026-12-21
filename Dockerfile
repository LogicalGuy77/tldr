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

# Install standalone Piper Neural TTS binary + high-quality studio voice (en_US-ryan-high)
# 100% self-hosted ($0), zero cloud IP rate limits, verified at build time
RUN mkdir -p /opt/piper/voices \
    && curl -fsSL https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_linux_x86_64.tar.gz \
       | tar -xz -C /opt \
    && curl -fsSL -o /opt/piper/voices/en_US-ryan-high.onnx \
       https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high/en_US-ryan-high.onnx \
    && curl -fsSL -o /opt/piper/voices/en_US-ryan-high.onnx.json \
       https://huggingface.co/rhasspy/piper-voices/resolve/main/en/en_US/ryan/high/en_US-ryan-high.onnx.json \
    && chmod +x /opt/piper/piper \
    && echo "Ready." | LD_LIBRARY_PATH=/opt/piper /opt/piper/piper --model /opt/piper/voices/en_US-ryan-high.onnx --output_file /tmp/piper-check.wav \
    && rm -f /tmp/piper-check.wav

WORKDIR /app

# Install Node dependencies cleanly
COPY package.json package-lock.json ./
RUN npm ci

# Copy application source
COPY . .

# Build Next.js production bundle + pre-build Remotion bundle & headless Chromium
# (Pre-bundling eliminates +500MB Webpack RAM spikes during live MP4 exports!)
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build && node scripts/bundle-remotion.mjs

# Ensure runtime writable directories for Hugging Face Spaces non-root user (UID 1000)
RUN mkdir -p /app/data/projects /tmp/remotion-cache \
    && chmod -R 777 /app/data /tmp/remotion-cache

# Railway automatically injects PORT at runtime; default to 3000
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV MANIM_QUALITY=m
ENV MANIM_CONCURRENCY=1

EXPOSE 3000

CMD ["npm", "run", "start"]
