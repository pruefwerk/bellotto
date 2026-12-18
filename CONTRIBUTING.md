# Contributing to Bellotto

External contributions are currently closed. The contribution terms are in Section 7 of the [license](LICENSE).

## Develop and review changes

1. Set up the checkout and run the development checks in the [README](README.md#build-from-source).
2. Use small synthetic models to reproduce rendering or integration issues. Keep geometry independent of the DOM and preserve stable element IDs and selection across drawing styles. Compare rendered fixtures before updating expected hashes.
3. Describe API changes, effects on saved models, and any migration steps in the change description. Run `npm run package:check` to verify changes to package imports with an installed consumer.

Use synthetic models and telemetry in examples. Document the origin and license of any new third-party assets.
