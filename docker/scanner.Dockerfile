FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
WORKDIR /app/scanner

COPY scanner/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=10001:10001 scanner/engine ./engine
COPY --chown=10001:10001 scanner/fixtures ./fixtures
COPY --chown=10001:10001 scanner/workers ./workers

RUN useradd --system --uid 10001 --no-create-home scanner
USER 10001:10001
CMD ["python", "-m", "workers.redis_worker"]
