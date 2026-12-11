# Provider setup

The app starts with demo fixtures. Selecting a sample on the landing page fills in a brief without contacting a provider. Submitting a run, testing a connection, and requesting a review or image can contact configured providers. To use a live provider, set environment variables in `.env` or through your service manager, restart the app, then check provider readiness in **Settings**. API keys stay on the server. Configure provider accounts and API access separately from any ChatGPT subscription.

## Text generation

Choose a model with Chat Completions and JSON mode. Use the exact model identifier available to your account.

```dotenv
TEXT_PROVIDER=openai-compatible
TEXT_BASE_URL=https://api.openai.com/v1
TEXT_API_KEY=your_api_key
TEXT_MODEL=your_chat_completions_model
TEXT_JSON_MODE=json_object
```

The adapter calls `/chat/completions`. Hosted APIs receive `max_completion_tokens`. Local model hosts receive `max_tokens`. Set `TEXT_JSON_MODE=json_schema` for endpoints that support schema-constrained outputs with the task’s JSON Schema features. Both modes validate output with Zod and reject evidence IDs outside the run. Generated hashtag strings are normalized to a leading hash and Unicode word characters before validation. Smaller or incompatible models can return invalid or incomplete content. Set `TEXT_TIMEOUT_MS` up to 600000 for slow local models. The default is 65000.

For Ollama, install a compatible model and use `http://127.0.0.1:11434/v1` as `TEXT_BASE_URL`. Set `TEXT_MODEL` to the name you pulled and leave the key blank. With Compose, use `http://host.docker.internal:11434/v1` or `http://ollama:11434/v1` for a service on the same trusted Compose network. On Linux the model server must be reachable from the Docker bridge. Scope its listener with your firewall. For llama.cpp, run `llama-server` on a local port, set `TEXT_BASE_URL` to its `/v1` endpoint, and use your model alias.

The explicit text connection test sends one JSON request. A full draft also checks the model’s ability to match more complex output contracts. Build verification used llama.cpp b13032 with Qwen2.5-0.5B-Instruct Q4_K_M, schema mode, a 240-second per-call timeout, and a four-source limit. See [build status](../BUILD_STATUS.md) for the result and constraints.

[OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) · [Ollama OpenAI compatibility](https://docs.ollama.com/api/openai-compatibility) · [llama.cpp server](https://github.com/ggml-org/llama.cpp/tree/master/tools/server)

## RSS and search

RSS and Atom work independently of Brave Search. Add a public feed in Settings and select it during research. The worker reads up to 12 items per feed, keeps up to `MAX_SOURCE_ITEMS` distinct records per run, and marks older, undated, and future-dated items. Manual mode uses supplied links and notes.

On networks that require a trusted HTTP CONNECT proxy, set `RSS_PROXY_URL` to its HTTP(S) origin. Feed addresses are resolved locally and validated first. CONNECT uses the selected public IP, then TLS and the Host header use the original hostname. The proxy must allow numeric CONNECT destinations. Configure a trusted Node CA file if your network has a private CA.

```dotenv
SEARCH_PROVIDER=brave
SEARCH_API_KEY=your_brave_api_key
```

Brave receives the query, niche, date window and supported country and language values. The application keeps result URLs and short snippets, plus publication dates when reported. Open the original pages before citing a factual claim.

[Brave Search API](https://api-dashboard.search.brave.com/documentation/services/web-search)

## Images

```dotenv
IMAGE_PROVIDER=openai
IMAGE_API_KEY=your_openai_api_key
IMAGE_MODEL=gpt-image-1
```

The adapter requests one medium-quality PNG via OpenAI Images Generations. Supported GPT Image model IDs are `gpt-image-1`, `gpt-image-1-mini`, and `gpt-image-1.5`, subject to account access. Available ratios map to 1024×1024, 1024×1536, and 1536×1024. Provider output is validated and saved as WebP. Reference generation and editing are future scope. A successful image connection test generates and discards one image and can incur the usual charge.

The composer opt-in generates one image for the first chosen platform after saving text drafts. Visual Studio lets you check and edit the prompt before requesting an image for a specific draft. The image provider receives the prompt and image settings. Leave the composer option off to check privacy-sensitive prompts yourself.

If an image request has an uncertain outcome, check provider usage before making another request. Saved text and visual prompts remain accessible.

[OpenAI Images Generations](https://developers.openai.com/api/reference/resources/images/methods/generate)

## Request accounting

A LinkedIn run normally reserves one text request for ranking and four for briefing, writing, reviewing, and creative work. Each additional platform adds four. Search and image generation add one each when selected. Transient retries consume the same run budget. Auxiliary jobs have their own caps. Requests already sent may be billable after cancellation. The workspace shows request attempts and provider-reported tokens when supplied. Pricing varies by provider and account.
