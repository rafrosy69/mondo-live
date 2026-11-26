FROM python:3.12-slim

# nessuna dipendenza da installare: il progetto usa solo la libreria standard
ENV PYTHONUNBUFFERED=1 PORT=8000 HOST=0.0.0.0

WORKDIR /app
COPY news_server.py index.html README.md ./

RUN useradd -m app && chown -R app:app /app
USER app

EXPOSE 8000

HEALTHCHECK --interval=60s --timeout=6s --start-period=20s \
  CMD python -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:'+os.environ['PORT']+'/api/health',timeout=5)"

CMD ["python", "news_server.py"]
