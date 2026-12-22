FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 GYMORA_MODEL_DIR=/worker/models
WORKDIR /worker
RUN apt-get update && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt && pip install --no-cache-dir --no-deps mediapipe==0.10.21
# Detector weights (YOLOX, Apache-2.0) are fetched at build time and checked against their SHA-256.
COPY models.py ./
RUN python -c "from models import resolve_model; resolve_model('yolox_s.onnx'); resolve_model('yolox_tiny.onnx')"
COPY occupancy.py pose.py worker.py zone_check.py ./
ENTRYPOINT ["python", "worker.py"]
