FROM node:22-alpine AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN CYPRESS_INSTALL_BINARY=0 npm ci
COPY frontend/ .
RUN npm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/ ./backend/
COPY migrations/ ./migrations/
COPY scripts/start_prod.sh ./scripts/
COPY --from=frontend-build /app/frontend/dist ./frontend/dist

RUN useradd --system --no-create-home musync
USER musync

EXPOSE 5001
CMD ["./scripts/start_prod.sh", "all"]
