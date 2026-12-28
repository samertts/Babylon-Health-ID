FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 TESSERACT_LANG=ara+eng BHI_PRIVATE_STORAGE=/srv/private
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-ara tesseract-ocr-eng libgl1 && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/babylon-health-id
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app
COPY backend/run.py ./run.py
RUN useradd --create-home --uid 10001 appuser && mkdir -p /srv/private && chown -R appuser:appuser /srv/private /srv/babylon-health-id
USER appuser
EXPOSE 8080
CMD ["gunicorn","--bind","0.0.0.0:8080","--workers","2","--threads","4","--timeout","60","run:app"]
