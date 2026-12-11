FROM python:3.13-slim

RUN apt-get update && apt-get install -y --no-install-recommends libreoffice-writer \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --create-home --uid 10001 converter

WORKDIR /app
COPY server.py /app/server.py
USER converter
ENV PYTHONDONTWRITEBYTECODE=1
EXPOSE 8080
ENTRYPOINT ["python", "-I", "/app/server.py"]
