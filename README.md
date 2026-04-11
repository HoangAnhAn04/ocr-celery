# OCR Celery Pipeline

Hệ thống OCR bất đồng bộ sử dụng FastAPI + Celery + RabbitMQ + PostgreSQL, có UI để gửi job và theo dõi trạng thái xử lý.

## 1) Tổng quan kiến trúc

- API gateway: `app/main_celery.py` (port mặc định `9090`)
- Broker: RabbitMQ (`5672`, dashboard `15672`)
- Result backend: PostgreSQL (`5432`)
- Detectron2 microservice: `app/detectron2_api.py` (port `8003`)
- Vision LLM endpoint: mặc định `http://localhost:8005/v1/chat/completions`
- Verify endpoint (Ollama): mặc định `http://172.16.30.69:11434/api/chat`
- UI static: thư mục `ui/`

Pipeline Celery theo queue:

1. `prepare_queue` -> routing + chuẩn bị dữ liệu
2. `process_queue` -> OCR/flow xử lý chính
3. `webhook_queue` -> gửi callback kết quả
4. `db_queue` -> lưu kết quả xử lý
5. `verify_queue` -> verify bổ sung

## 2) Yêu cầu hệ thống

- Docker + Docker Compose
- Python 3.10/3.11
- GPU + CUDA (khuyến nghị cho Detectron2/vLLM)
- Linux/WSL2 khuyến nghị (script hiện tại đang hardcode đường dẫn Linux)

Lưu ý:

- File `start-service.sh` đang dùng đường dẫn `/home/...`, cần chỉnh lại nếu máy bạn khác.
- Trên Windows nên chạy trong WSL2 để ổn định hơn.

## 3) Cài đặt

### 3.1 Clone và cài dependency Python

```bash
python -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements_v3.txt
```

Nếu dùng PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install -r requirements_v3.txt
```

### 3.2 Khởi động RabbitMQ + PostgreSQL

```bash
docker compose up -d
```

Kiểm tra nhanh:

- RabbitMQ UI: `http://localhost:15672` (guest/guest)
- PostgreSQL: `localhost:5432`

## 4) Cấu hình môi trường (.env)

Tạo file `.env` tại root project, ví dụ:

```env
# Bắt buộc cho Celery
CELERY_BROKER_URL=amqp://guest:guest@localhost:5672//
CELERY_RESULT_BACKEND=db+postgresql://celery_user:tryAndTouchThisBitch@localhost:5432/celery_results

# DB metadata/template (nếu cần truy vấn DB nghiệp vụ)
POSTGRES_HOST=localhost
POSTGRES_DB=digi_ocr_ocr_cq
POSTGRES_USER=user
POSTGRES_PW=your_password

# Service endpoint
DETECTRON2_API_URL=http://localhost:8003/detectron2/detect
VLLM_API_URL=http://localhost:8005/v1/chat/completions
OLLAMA_API_URL=http://localhost:11434/api/chat
FLOWER_URL=http://localhost:5555

# Tùy chọn
DETAIL_VERIFY_CHECK=true
S3_REGION=us-east-1
S3_SSL=false
ORG_NAME_1=
ORG_NAME_4=
LLM_MODEL=
```

## 5) Chạy dịch vụ

Có 2 cách: dùng script có sẵn hoặc chạy tay.

### 5.1 Cách 1 - Script có sẵn (Linux/WSL)

Chỉnh lại biến đường dẫn trong `start-service.sh` trước khi chạy:

- `CONDA_PATH`
- `CONDA_ENV_NAME`
- `PROJECT_DIR`

Sau đó:

```bash
bash start-service.sh
```

Dừng dịch vụ:

```bash
bash stop-service.sh
```

### 5.2 Cách 2 - Chạy tay từng thành phần

Mở nhiều terminal:

Terminal 1 - Detectron2 service

```bash
uvicorn app.detectron2_api:app --host 0.0.0.0 --port 8003
```

Terminal 2 - Main API

```bash
uvicorn app.main_celery:app --host 0.0.0.0 --port 9090
```

Terminal 3-7 - Celery workers

```bash
celery -A app.celery_app worker --loglevel=INFO --queues=prepare_queue --concurrency=1
celery -A app.celery_app worker --loglevel=INFO --queues=process_queue --concurrency=1
celery -A app.celery_app worker --loglevel=INFO --queues=webhook_queue --concurrency=1
celery -A app.celery_app worker --loglevel=INFO --queues=db_queue --concurrency=1
celery -A app.celery_app worker --loglevel=INFO --queues=verify_queue --concurrency=1
```

Terminal 8 - Flower (tùy chọn)

```bash
celery -A app.celery_app flower --port=5555
```

## 6) Chạy UI demo

UI trong thư mục `ui/` là static web, có JavaScript trong `ui/app.js`.

Chạy nhanh:

```bash
cd ui
python -m http.server 8080
```

Mở trình duyệt: `http://localhost:8080`

Mặc định UI gọi backend:

- API base: `http://localhost:9090`
- Submit OCR: `POST /api/submit-ocr`
- Poll status: `GET /api/request-status/{request_id}`

Lưu ý quan trọng:

- File chọn trên UI chủ yếu để preview.
- Pipeline OCR thật sử dụng payload có `s3_path`, `access_key`, `secret_key`, `endpoint`.

## 7) API chính để test

### Healthcheck

```bash
curl http://localhost:9090/health
```

### Submit OCR

```bash
curl -X POST http://localhost:9090/api/submit-ocr \
  -H "Content-Type: application/json" \
  -d '{
    "s3_path":"s3://bucket/path/file.pdf",
    "customer_id":1,
    "config_template_id":1,
    "callback_url":"http://localhost:9090/health",
    "access_key":"your_access_key",
    "secret_key":"your_secret_key",
    "endpoint":"http://localhost:9000",
    "document_id":123
  }'
```

### Check status

```bash
curl http://localhost:9090/api/request-status/<request_id>
```

## 8) Lỗi thường gặp

### Lỗi `CELERY_BROKER_URL and CELERY_RESULT_BACKEND must be set`

- Chưa tạo `.env` hoặc chưa export biến môi trường.

### UI mở được nhưng OCR không chạy

- Backend/API hoặc workers chưa chạy.
- Payload thiếu `s3_path`/S3 credentials.

### Script start không chạy trên Windows

- Script đang phụ thuộc Linux path (`/home/...`).
- Nên chạy trong WSL2 hoặc chạy tay từng service.

### Detectron2 lỗi model/đường dẫn

- Kiểm tra weight file trong `detectron_weights/`.
- Kiểm tra path hardcode trong `app/detectron2_api.py`.

## 9) Cấu trúc thư mục

```text
app/                 # FastAPI, Celery tasks, OCR flows
ui/                  # Giao diện demo (index.html, styles.css, app.js)
detectron_weights/   # Trọng số model detectron2
docker-compose.yaml  # RabbitMQ + PostgreSQL
start-service.sh     # Script start (Linux/WSL)
stop-service.sh      # Script stop
```

## 10) Ghi chú

- README này mô tả trạng thái hiện tại của repo để chạy demo và vận hành local.
- Nếu đóng gói nộp bài/production, cần bổ sung Dockerfile app, CI/CD multi-arch, docs sơ đồ `.mmd` và tracing Jaeger/OTEL.
