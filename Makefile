.DEFAULT_GOAL := help
.PHONY: help install dev build preview typecheck lint test test-watch verify clean

help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-12s %s\n", $$1, $$2}'

install: ## Install dependencies
	npm install --no-fund --no-audit

dev: ## Run the Vite dev server
	npm run dev

build: ## Typecheck and build for production
	npm run build

preview: ## Serve the production build locally
	npm run preview

typecheck: ## Typecheck the project
	npm run typecheck

lint: ## Lint the project
	npm run lint

test: ## Run the test suite once
	npm test

test-watch: ## Run the test suite in watch mode
	npm run test:watch

verify: typecheck lint test build ## Run every check and build

clean: ## Remove build output and local caches
	rm -rf dist coverage node_modules/.vite
