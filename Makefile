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

ifeq ($(OS),Windows_NT)
NULL_DEVICE := NUL
else
NULL_DEVICE := /dev/null
endif

deploy: archive
	@node -e "if (['CALDAV_URL','CALDAV_USER','CALDAV_PASSWORD'].some(k => !process.env[k])) {console.error('Missing CalDAV settings'); process.exit(1)}"
	@yc serverless function version create --function-name booking --runtime nodejs22 --entrypoint index.handler --memory 128m --execution-timeout 10s --source-path function.zip --environment "CALDAV_URL=$(CALDAV_URL),CALDAV_USER=$(CALDAV_USER),CALDAV_PASSWORD=$(CALDAV_PASSWORD)" > $(NULL_DEVICE)
