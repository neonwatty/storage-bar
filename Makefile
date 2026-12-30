.PHONY: tools project open format lint test release routine-release report-test qa-release dead-code scanner-check check
.NOTPARALLEL:

PROJECT := StorageBar.xcodeproj
XCODE := xcodebuild -quiet -project $(PROJECT) -scheme StorageBar -destination 'platform=macOS,arch=$(shell uname -m)'

tools:
	./scripts/install-tools

project: tools
	.tools/bin/xcodegen generate

open: project
	open $(PROJECT)

format:
	xcrun swift-format format --in-place --recursive App ScopeEditor ScanWorker CacheWorker Scheduling scripts/schedule-fixture Tests RoutineRelease

lint: tools
	xcrun swiftc -swift-version 6 -warnings-as-errors -typecheck Scheduling/*.swift scripts/schedule-fixture/Driver/*.swift scripts/schedule-fixture/main.swift
	xcrun swiftc -swift-version 6 -warnings-as-errors -parse-as-library -typecheck Scheduling/*.swift scripts/schedule-fixture/Driver/*.swift scripts/schedule-fixture/Settings/*.swift
	bash -n scripts/stage-schedule-settings
	bash -n scripts/stage-routine-release
	bash -n scripts/stage-local-qa
	xcrun swift-format lint --strict --recursive App ScopeEditor ScanWorker CacheWorker Scheduling scripts/schedule-fixture Tests RoutineRelease
	.tools/bin/swiftlint lint --strict --no-cache

test: project
	$(XCODE) -configuration Debug -derivedDataPath .build/debug test

release: project
	$(XCODE) -configuration Release -derivedDataPath .build/release COMPILER_INDEX_STORE_ENABLE=YES clean build

routine-release: project
	xcodebuild -quiet -project $(PROJECT) -scheme StorageBarRoutine -destination 'platform=macOS,arch=$(shell uname -m)' \
		-configuration Release -derivedDataPath .build/routine COMPILER_INDEX_STORE_ENABLE=YES clean build

report-test: project
	xcodebuild -quiet -project $(PROJECT) -scheme StorageBarReportTests -destination 'platform=macOS,arch=$(shell uname -m)' \
		-configuration Release -derivedDataPath .build/reports test

qa-release: project
	$(XCODE) -configuration Release -derivedDataPath .build/qa \
		SWIFT_ACTIVE_COMPILATION_CONDITIONS=STORAGEBAR_LOCAL_QA clean build

dead-code: release routine-release
	.tools/bin/periphery scan --project $(PROJECT) --schemes StorageBar StorageBarRoutine --exclude-tests --skip-build \
		--index-store-path .build/release/Index.noindex/DataStore .build/routine/Index.noindex/DataStore \
		--strict --disable-update-check --relative-results

scanner-check:
	npm --prefix Scanner run check

check: scanner-check lint test report-test qa-release dead-code
