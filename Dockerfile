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
    espeak-ng \
    python3-venv \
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

# Install Kokoro-82M (kokoro-onnx) in dedicated Python 3.13 venv (near-ElevenLabs CPU neural TTS, $0)
RUN /usr/bin/python3 -m venv /opt/kokoro-venv \
    && /opt/kokoro-venv/bin/pip install --no-cache-dir --upgrade pip \
    && /opt/kokoro-venv/bin/pip install --no-cache-dir kokoro-onnx soundfile \
    && mkdir -p /opt/kokoro \
    && curl -fsSL -o /opt/kokoro/kokoro-v1.0.int8.onnx \
       https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx \
    && curl -fsSL -o /opt/kokoro/voices-v1.0.bin \
       https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin \
    && /opt/kokoro-venv/bin/python -c "from kokoro_onnx import Kokoro; k = Kokoro('/opt/kokoro/kokoro-v1.0.int8.onnx', '/opt/kokoro/voices-v1.0.bin'); s, sr = k.create('Ready.', voice='am_michael', speed=0.95, lang='en-us'); assert len(s) > 1000; print('Kokoro OK:', sr, len(s))"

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

# Railway automatically injects PORT at runtime; default to 3000
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV MANIM_QUALITY=m
ENV MANIM_CONCURRENCY=1

EXPOSE 3000

CMD ["npm", "run", "start"]
