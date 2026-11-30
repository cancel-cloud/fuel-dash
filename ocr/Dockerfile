FROM python:3.11.14-slim-bookworm
ENV PYTHONUNBUFFERED=1 PIP_DISABLE_PIP_VERSION_CHECK=1 HOME=/home/ocr PADDLE_PDX_MODEL_SOURCE=BOS PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK=True OMP_NUM_THREADS=2
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libglib2.0-0 libgl1 && rm -rf /var/lib/apt/lists/* && useradd -m -u 1000 ocr
WORKDIR /worker
COPY ocr/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY ocr/engine.py .
RUN python engine.py && find /home/ocr -type f -exec sha256sum {} \; > /worker/model-sha256.txt && chown -R ocr:ocr /home/ocr
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng && rm -rf /var/lib/apt/lists/*
COPY ocr/server.py ocr/readers.py ./
USER ocr
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=3)"
CMD ["python", "server.py"]
