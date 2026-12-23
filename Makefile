.PHONY: install lint test archive deploy

install:
	npm ci

lint:
	npm run lint

test:
	npm test

archive:
ifeq ($(OS),Windows_NT)
	tar.exe -a -cf function.zip index.js src consultants.json package.json package-lock.json
else
	rm -f function.zip
	zip -r function.zip index.js src consultants.json package.json package-lock.json
endif

deploy: archive
	yc serverless function version create --function-name booking --runtime nodejs22 --entrypoint index.handler --memory 128m --execution-timeout 10s --source-path function.zip
