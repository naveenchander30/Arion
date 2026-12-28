.PHONY: help up down logs test benchmark clean

help:
	@echo "make up         build and start MuSync on http://127.0.0.1:5001"
	@echo "make down       stop it"
	@echo "make logs       follow the web and worker logs"
	@echo "make test       run the backend and frontend tests"
	@echo "make benchmark  measure the track matcher on the labelled cases"
	@echo "make clean      stop it and DELETE its database"

up:
	docker compose up --build --detach --wait

down:
	docker compose down

logs:
	docker compose logs --follow web worker

test:
	python -m pytest backend/tests
	cd frontend && npx vitest run

benchmark:
	python -m backend.benchmark

clean:
	docker compose down --volumes
