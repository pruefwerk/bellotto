# Security

## Report a security issue

Contact the maintainer through your existing private project channel. Include the Bellotto version, where the issue occurs, and a minimal reproduction with synthetic data. Keep credentials and customer data out of the report.

## Handle inputs in your application

The preview expects trusted inputs. The host application handles authorization and should validate incoming data and set resource limits before import. Run costly geometry imports in a disposable worker with a host-enforced deadline. View SVG from third-party content in an isolated context. See the [developer guide](docs/api.md#input-and-errors) for Bellotto's input limits and error codes.
