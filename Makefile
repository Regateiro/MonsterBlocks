INSTALL_PATH=~/.local/share/FoundryVTT/Data/modules/monsterblock
MODULE_VERSION := $(shell python3 -c "import json; print(json.load(open('module.json'))['version'])")
RELEASE_TAG := v$(MODULE_VERSION)

.PHONY: install lint test check clean compress release

lint:
	npm run lint

test:
	npm test

check: lint test

clean:
	rm -f module.zip

compress:
	gulp

install: compress
	rm -rf $(INSTALL_PATH)
	mkdir $(INSTALL_PATH)
	unzip module.zip -d $(INSTALL_PATH)

release:
	@echo "Releasing Monster Blocks $(MODULE_VERSION) as $(RELEASE_TAG)"
	@test -z "$$(git status --porcelain)" || { echo "Working tree is dirty; commit before releasing."; exit 1; }
	@if git rev-parse -q --verify "refs/tags/$(RELEASE_TAG)" >/dev/null; then echo "Tag $(RELEASE_TAG) already exists."; exit 1; fi
	@git tag -a "$(RELEASE_TAG)" -m "Monster Blocks $(MODULE_VERSION)"
	@git push origin "$(RELEASE_TAG)"
	@echo "Pushed $(RELEASE_TAG); CI will create the release with module.zip and module.json."
