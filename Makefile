# TraceBlood. Needs the Blood toolchain in package.blood and a C compiler.
BLOOD ?= blood

.PHONY: all check test build pack linux shop score crash load ai many sdks
all: check test build

check: src/assets.blood
	$(BLOOD) check
	$(BLOOD) lint

test: src/assets.blood
	$(BLOOD) test

build: src/assets.blood
	@mkdir -p build
	$(BLOOD) build traceblood.main --release -o build/traceblood

src/assets.blood: ui/index.html ui/app.js ui/board.js site/organ.js site/style.css site/mark.svg tools/python.sh tools/login.sh tools/assets.sh
	tools/assets.sh && touch $@

# What install.sh downloads. KIND is linux-x86_64, linux-arm64 or macos-arm64.
pack:
	tar -czf build/traceblood-$(KIND).tar.gz -C build traceblood -C .. LICENSE

# A Linux program, built and tested in Docker.
linux:
	docker build --output build/linux .

# The demo shop. Needs `build/traceblood serve --now 15 --before 120` in another terminal.
shop:
	lab/shop/shop.sh
score:
	python3 lab/score.py
crash:
	python3 lab/crash.py
load:
	python3 lab/load.py
many:
	python3 lab/many.py
# The OpenAI and Anthropic libraries, traced. Needs TraceBlood running, and uv.
sdks:
	uv run --python 3.12 --with openai --with anthropic build/traceblood run --name sdks -- python lab/sdks.py
# LiteLLM with a pretend provider and people using it.
ai:
	lab/ai/ai.sh
