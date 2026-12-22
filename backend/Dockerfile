FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
# Validate source provenance before downloading exactly pinned CPU wheels.
COPY requirements.txt requirements-dev.txt requirements-tooling.in ./
COPY requirements-locks ./requirements-locks
COPY app/operations/dependency_lock.py ./app/operations/dependency_lock.py
COPY scripts/check_dependency_locks.py ./scripts/check_dependency_locks.py
RUN python scripts/check_dependency_locks.py \
    && python -m pip install --require-hashes --no-deps --only-binary=:all: \
       --index-url https://download.pytorch.org/whl/cpu -r requirements-locks/torch-cpu.lock \
    && python -c "import platform, subprocess, sys; lock = {'aarch64': 'linux-arm64.lock', 'x86_64': 'linux-amd64.lock'}[platform.machine()]; subprocess.run([sys.executable, '-m', 'pip', 'install', '--require-hashes', '--only-binary=:all:', '-r', 'requirements-locks/' + lock], check=True)" \
    && python -m pip check
# Read Word locally and render paged previews through the bundled Python provider.
RUN apt-get update \
    && apt-get install --no-install-recommends -y libreoffice-writer libreoffice-script-provider-python python3-uno fonts-noto-core fonts-liberation \
    && rm -rf /var/lib/apt/lists/*
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid app --create-home app
COPY --chown=app:app app ./app
COPY --chown=app:app alembic ./alembic
COPY --chown=app:app alembic.ini ./
COPY --chown=app:app scripts ./scripts
RUN mkdir -p office-ipc data/uploads data/chroma data/embedding_models data/research/runtime data/ocr data/word_previews \
    && chown -R app:app /app
USER app
EXPOSE 8000
HEALTHCHECK --interval=20s --timeout=5s --start-period=30s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
