.PHONY: dev backend frontend train test build

dev:
	./dev.sh

backend:
	cd backend && .venv/Scripts/python.exe -m uvicorn app.api.main:app --host 127.0.0.1 --port 8000

frontend:
	cd frontend && npm.cmd run dev -- --port 5173 --strictPort

train:
	cd backend && .venv/Scripts/python.exe -m app.ml.train_models

test:
	cd backend && .venv/Scripts/python.exe -m pytest -v

build:
	cd frontend && npx.cmd tsc --noEmit -p tsconfig.app.json && npm.cmd run lint && npm.cmd run build
