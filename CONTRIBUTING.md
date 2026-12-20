# Contributing to Catyq

Read the [architecture](docs/architecture.md) and [testing guide](docs/testing.md). Run `make setup` once, then `make check test-db smoke`. Use synthetic data and keep private statements, passwords, signing keys and SQLite files out of the repository.

Keep the self-hosted setup small. Support one owner and a single SQLite file. When replacing an implementation, remove the retired code, configuration and setup instructions in the same change.

Keep financial changes separate from code moves. For a calculation change, add an example with a fixed date and expected integer kopecks. For an API change, update [OpenAPI](backend/crates/app/openapi.json), [shared examples](fixtures/api/) and client tests in the same change.

Use `make format` and `make format-check` with the [formatting tools](docs/testing.md#source-formatting). Run `make layout test-expense` for browser changes, `make android-check` for Android and `make container-check` for deployment. Include the commands, results and any device checks left in the change description. See [release builds](docs/releases.md) for versioning.
