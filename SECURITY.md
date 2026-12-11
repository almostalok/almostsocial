# Security and privacy

AlmostSocial is for one operator on a trusted machine. The default listener and Docker port mapping are loopback-only. The app has no account system. Keep the Docker network trusted. Remote use requires an operator-managed reverse proxy with authentication and TLS and network controls that prevent bypassing it. Set `APP_URL` to the authenticated HTTPS origin and preserve the client-facing Host or forward to a permitted loopback Host.

The app checks Host and Origin, uses a per-browser CSRF cookie and request token, sends restrictive headers, and does not enable CORS. Feed requests validate each redirect, reject nonpublic addresses and unsafe ports, pin a numeric address, and bound body size and duration. Custom XML entities and document type declarations are rejected. Linked pages in manual notes and search results are available for the creator to open. Evidence and model outputs are treated as data.

API keys belong in the server environment and stay out of workspace exports. Supported local images are validated and converted to WebP with metadata stripped. The landing page serves its fonts and images locally. Selecting a sample brief does not send data to a provider. There is no default telemetry. [Backup and deletion](docs/architecture.md#backup-and-deletion) · [Provider requests](docs/providers.md)

Please report suspected vulnerabilities privately to the repository owner. Include the affected version and context needed to evaluate the issue while keeping credentials and personal data private. Before public distribution, the owner should configure a private reporting channel in the official repository.
