"""
Any OpenAI-compatible chat-completions server: LM Studio, llama.cpp's server, vLLM, OpenRouter,
OpenAI itself (`LLM_PROVIDER=openai`).

It speaks the common subset every one of them accepts: `POST {base}/chat/completions` (streamed
as SSE `data:` lines ending in `[DONE]`), `GET {base}/models` and `POST {base}/embeddings`. So
it sends no `top_k`, `num_ctx` or `keep_alive`: OpenAI refuses arguments it does not know, and
the server, not the request, decides the context window and how long a model stays loaded.

Reasoning arrives in a delta's `reasoning_content` (llama.cpp, vLLM, LM Studio) or `reasoning`
(OpenRouter); either is framed in the same thought sentinels Ollama's is, so the gateway and the
SSE layer see one representation. The API key is a bearer header and goes nowhere else.
"""

import json
import logging
from collections.abc import AsyncIterator

import httpx

from ...config import settings
from .base import LLMProvider
from .ollama import THOUGHT_CLOSE, THOUGHT_OPEN, StreamMetrics, strip_thoughts_from_messages

logger = logging.getLogger(__name__)

#: How each image's base64 begins, for its data URL; Ollama takes bare base64.
_IMAGE_TYPES = {"/9j/": "image/jpeg", "iVBOR": "image/png", "R0lG": "image/gif", "UklG": "image/webp"}
#: Where servers put a model's context window in `/models` (OpenRouter, LM Studio; vLLM).
_CONTEXT_KEYS = ("context_length", "max_model_len", "max_context_length")


def _image_url(b64: str) -> str:
    mime = next((m for head, m in _IMAGE_TYPES.items() if b64.startswith(head)), "image/png")
    return f"data:{mime};base64,{b64}"


def to_openai_messages(messages: list[dict], system_prompt: str) -> list[dict]:
    """The history in the chat-completions shape: images become content parts, before the text."""
    out: list[dict] = [{"role": "system", "content": system_prompt}]
    for msg in strip_thoughts_from_messages(messages):
        images = msg.get("images") or []
        if not images:
            out.append({"role": msg.get("role"), "content": msg.get("content", "")})
            continue
        parts: list[dict] = [{"type": "image_url", "image_url": {"url": _image_url(i)}} for i in images]
        parts.append({"type": "text", "text": msg.get("content", "")})
        out.append({"role": msg.get("role"), "content": parts})
    return out


def _failure(resp: httpx.Response) -> str:
    """What went wrong, in words a self-hoster can act on. The body is cut short."""
    if resp.status_code in (401, 403):
        return f"The server refused the request ({resp.status_code}): check OPENAI_API_KEY"
    return f"The server answered {resp.status_code}: {resp.text[:200]}"


class OpenAICompatProvider(LLMProvider):
    name = "openai"
    #: Not something the chat-completions API can ask for; the server decides.
    keep_alive = ""
    unsent_options = ("top_k", "num_ctx", "keep_alive")

    def __init__(self) -> None:
        self.base_url = settings.openai_base_url.rstrip("/")
        self.model = settings.openai_model
        self.api_key = settings.openai_api_key
        self.temperature = settings.ollama_temperature
        self.top_p = settings.ollama_top_p
        self._context_lengths: dict[tuple[str, str], int | None] = {}

    @property
    def key_set(self) -> bool:
        return bool(self.api_key.get_secret_value())

    def _headers(self) -> dict[str, str]:
        key = self.api_key.get_secret_value()
        return {"Authorization": f"Bearer {key}"} if key else {}

    def _url(self, base_url: str | None, path: str) -> str:
        return f"{(base_url or self.base_url).rstrip('/')}{path}"

    async def _models(self, base_url: str | None) -> list[dict] | None:
        """`GET /models`'s list, or None when the server does not answer with one."""
        try:
            async with httpx.AsyncClient(timeout=5) as client:
                resp = await client.get(self._url(base_url, "/models"), headers=self._headers())
            if resp.status_code != 200:
                return None
            return resp.json().get("data") or []
        except (httpx.HTTPError, ValueError):
            return None

    async def is_available(self, base_url: str | None = None) -> bool:
        return await self._models(base_url) is not None

    async def list_models(self, base_url: str | None = None) -> list[dict]:
        return [{"name": m.get("id", ""), "size": 0} for m in await self._models(base_url) or []]

    async def model_exists(self, model_name: str, base_url: str | None = None) -> bool:
        return any(m.get("id") == model_name for m in await self._models(base_url) or [])

    async def get_context_length(self, model_name: str, base_url: str | None = None) -> int | None:
        """The window `/models` reports, when the server reports one (most say nothing)."""
        key = (base_url or self.base_url, model_name)
        if key not in self._context_lengths:
            entry = next((m for m in await self._models(base_url) or [] if m.get("id") == model_name), {})
            found = next((entry[k] for k in _CONTEXT_KEYS if entry.get(k)), None)
            self._context_lengths[key] = int(found) if found else None
        return self._context_lengths[key]

    async def ping_model(self, model_name: str, base_url: str | None = None) -> tuple[bool, str]:
        payload = {"model": model_name, "messages": [{"role": "user", "content": "hi"}], "max_tokens": 1}
        try:
            async with httpx.AsyncClient(timeout=30) as client:
                resp = await client.post(
                    self._url(base_url, "/chat/completions"), json=payload, headers=self._headers()
                )
        except httpx.HTTPError as e:
            return False, str(e) or type(e).__name__
        return (True, "") if resp.status_code == 200 else (False, _failure(resp))

    async def chat_stream(self, messages: list[dict], system_prompt: str) -> AsyncIterator[str]:
        async for chunk in self.chat_stream_with_metrics(messages, system_prompt):
            if isinstance(chunk, str):
                yield chunk

    async def chat_stream_with_metrics(
        self,
        messages: list[dict],
        system_prompt: str,
        *,
        temperature: float | None = None,
        top_p: float | None = None,
        top_k: int | None = None,
        thinking_enabled: bool = False,
        num_ctx: int | None = None,
        base_url: str | None = None,
        model: str | None = None,
    ) -> AsyncIterator[str | StreamMetrics]:
        """
        Stream tokens, then one StreamMetrics. `top_k` and `num_ctx` are accepted and not sent.
        Thinking is Gemma 4's `<|think|>`, as on Ollama; a model that reasons on its own sends
        its reasoning anyway, and it is framed the same way.
        """
        effective_model = model or self.model
        system = f"<|think|>\n{system_prompt}" if thinking_enabled else system_prompt
        payload = {
            "model": effective_model,
            "messages": to_openai_messages(messages, system),
            "stream": True,
            "stream_options": {"include_usage": True},
            "temperature": temperature if temperature is not None else self.temperature,
            "top_p": top_p if top_p is not None else self.top_p,
        }
        usage: dict = {}
        in_thought = False
        async with httpx.AsyncClient(timeout=300) as client:
            async with client.stream(
                "POST", self._url(base_url, "/chat/completions"), json=payload, headers=self._headers()
            ) as resp:
                if resp.status_code != 200:
                    await resp.aread()
                    raise ValueError(_failure(resp))
                async for line in resp.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    data = line[5:].strip()
                    if data == "[DONE]":
                        break
                    try:
                        chunk = json.loads(data)
                    except json.JSONDecodeError:
                        continue
                    usage = chunk.get("usage") or usage
                    for choice in chunk.get("choices") or []:
                        delta = choice.get("delta") or {}
                        if thought := delta.get("reasoning_content") or delta.get("reasoning"):
                            if not in_thought:
                                in_thought = True
                                yield THOUGHT_OPEN
                            yield thought
                        if token := delta.get("content"):
                            if in_thought:
                                in_thought = False
                                yield THOUGHT_CLOSE
                            yield token
        if in_thought:
            yield THOUGHT_CLOSE
        yield StreamMetrics(
            tokens_in=usage.get("prompt_tokens"), tokens_out=usage.get("completion_tokens"), model=effective_model
        )

    async def generate_structured(
        self,
        messages: list[dict],
        system_prompt: str,
        *,
        temperature: float | None = None,
        top_p: float | None = None,
        top_k: int | None = None,
        num_ctx: int | None = None,
        base_url: str | None = None,
        model: str | None = None,
        response_schema: dict | None = None,
        thinking_enabled: bool = False,
    ) -> tuple[str, StreamMetrics | None]:
        """
        One call constrained to the schema (`response_format: json_schema`). A server that
        refuses the schema (400, 422) is asked again in plain JSON mode, and the metrics say so.
        """
        effective_model = model or self.model
        system = f"<|think|>\n{system_prompt}" if thinking_enabled else system_prompt
        payload: dict = {
            "model": effective_model,
            "messages": to_openai_messages(messages, system),
            "temperature": temperature if temperature is not None else self.temperature,
            "top_p": top_p if top_p is not None else self.top_p,
            "response_format": (
                {"type": "json_schema", "json_schema": {"name": "answer", "schema": response_schema}}
                if response_schema is not None
                else {"type": "json_object"}
            ),
        }
        url = self._url(base_url, "/chat/completions")
        schema_fallback = False
        async with httpx.AsyncClient(timeout=300) as client:
            resp = await client.post(url, json=payload, headers=self._headers())
            if resp.status_code in (400, 422) and response_schema is not None:
                logger.warning("generate_structured: schema rejected (%s), retrying as json_object", resp.status_code)
                payload["response_format"] = {"type": "json_object"}
                schema_fallback = True
                resp = await client.post(url, json=payload, headers=self._headers())
        if resp.status_code != 200:
            raise ValueError(_failure(resp))
        data = resp.json()
        message = (data.get("choices") or [{}])[0].get("message") or {}
        content = message.get("content") or ""
        if thought := message.get("reasoning_content") or message.get("reasoning"):
            content = f"{THOUGHT_OPEN}{thought}{THOUGHT_CLOSE}{content}"
        usage = data.get("usage") or {}
        metrics = StreamMetrics(
            tokens_in=usage.get("prompt_tokens"),
            tokens_out=usage.get("completion_tokens"),
            model=effective_model,
            schema_fallback=schema_fallback,
        )
        return content, metrics

    async def embed(
        self, texts: list[str], *, model: str, base_url: str | None = None, timeout: int = 120
    ) -> list[list[float]]:
        """`POST /embeddings`. Raises rather than returning empty vectors, as Ollama's does."""
        if not texts:
            return []
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(
                self._url(base_url, "/embeddings"), json={"model": model, "input": texts}, headers=self._headers()
            )
        if resp.status_code != 200:
            raise ValueError(f"Embedding failed: {_failure(resp)}")
        rows = sorted(resp.json().get("data") or [], key=lambda r: r.get("index", 0))
        if len(rows) != len(texts):
            raise ValueError(f"The server returned {len(rows)} embeddings for {len(texts)} passages")
        return [r["embedding"] for r in rows]


openai_provider = OpenAICompatProvider()
