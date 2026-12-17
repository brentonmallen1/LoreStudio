"""The OpenAI-compatible provider against a fake chat-completions server (httpx.MockTransport)."""

import json
from collections.abc import Callable

import httpx
import pytest
from pydantic import SecretStr

from app.schemas.llm_params import LLMParams
from app.services.llm import openai_compat
from app.services.llm.ollama import THOUGHT_CLOSE, THOUGHT_OPEN, StreamMetrics
from app.services.llm.openai_compat import OpenAICompatProvider, to_openai_messages

Handler = Callable[[httpx.Request], httpx.Response]


@pytest.fixture
def server(monkeypatch):
    """Route every AsyncClient the provider opens to `handler`; collect the requests."""
    seen: list[httpx.Request] = []
    real = httpx.AsyncClient

    def install(handler: Handler) -> list[httpx.Request]:
        def record(request: httpx.Request) -> httpx.Response:
            seen.append(request)
            return handler(request)

        monkeypatch.setattr(
            openai_compat.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(record), **kw)
        )
        return seen

    return install


def _provider(key: str = "sk-test") -> OpenAICompatProvider:
    p = OpenAICompatProvider()
    p.base_url, p.model, p.api_key = "http://llm.test/v1", "m1", SecretStr(key)
    return p


def _sse(*chunks: dict, done: bool = True) -> bytes:
    lines = [f"data: {json.dumps(c)}" for c in chunks] + (["data: [DONE]"] if done else [])
    return ("\n\n".join(lines) + "\n\n").encode()


async def _collect(p: OpenAICompatProvider, **kw) -> list:
    return [c async for c in p.chat_stream_with_metrics([{"role": "user", "content": "hi"}], "sys", **kw)]


async def test_a_stream_yields_reasoning_framed_then_the_answer_then_usage(server):
    # Given a server that streams reasoning, then content, then usage
    body = _sse(
        {"choices": [{"delta": {"reasoning_content": "hmm"}}]},
        {"choices": [{"delta": {"content": "Hel"}}]},
        {"choices": [{"delta": {"content": "lo"}}]},
        {"choices": [], "usage": {"prompt_tokens": 12, "completion_tokens": 3}},
    )
    seen = server(lambda r: httpx.Response(200, content=body))
    # When the provider streams
    out = await _collect(_provider(), temperature=0.5, top_k=9, num_ctx=4096)
    # Then the thought is framed, the tokens follow, and the metrics end it
    assert out[:5] == [THOUGHT_OPEN, "hmm", THOUGHT_CLOSE, "Hel", "lo"]
    assert out[5] == StreamMetrics(tokens_in=12, tokens_out=3, model="m1")
    sent = json.loads(seen[0].content)
    assert str(seen[0].url) == "http://llm.test/v1/chat/completions"
    assert sent["stream"] and sent["temperature"] == 0.5 and sent["messages"][0] == {"role": "system", "content": "sys"}
    assert "top_k" not in sent and "num_ctx" not in sent and "keep_alive" not in sent
    assert seen[0].headers["Authorization"] == "Bearer sk-test"


async def test_a_stream_that_ends_mid_thought_closes_it_and_skips_noise(server):
    # Given a stream with a comment line, a broken line, OpenRouter's `reasoning` and no [DONE]
    body = b": keep-alive\n\ndata: {broken\n\n" + _sse({"choices": [{"delta": {"reasoning": "x"}}]}, done=False)
    server(lambda r: httpx.Response(200, content=body))
    # When it streams with thinking on
    out = await _collect(_provider(), thinking_enabled=True)
    # Then the thought is closed and the metrics have no counts
    assert out == [THOUGHT_OPEN, "x", THOUGHT_CLOSE, StreamMetrics(tokens_in=None, tokens_out=None, model="m1")]


async def test_thinking_puts_gemmas_switch_at_the_head_of_the_system_prompt(server):
    seen = server(lambda r: httpx.Response(200, content=_sse()))
    await _collect(_provider(), thinking_enabled=True)
    assert json.loads(seen[0].content)["messages"][0]["content"] == "<|think|>\nsys"


async def test_an_error_status_raises_with_what_the_server_said(server):
    # Given a server that answers 500
    server(lambda r: httpx.Response(500, text="model crashed"))
    # When the provider streams, then the error says the status and the body
    with pytest.raises(ValueError, match="500: model crashed"):
        await _collect(_provider())


async def test_a_missing_key_sends_no_header_and_a_refusal_names_the_key(server):
    # Given no key and a server that wants one
    seen = server(lambda r: httpx.Response(401, json={"error": "no key"}))
    p = _provider(key="")
    # When the provider streams
    with pytest.raises(ValueError, match="OPENAI_API_KEY"):
        await _collect(p)
    # Then no Authorization header went out, and the account sees no key set
    assert "Authorization" not in seen[0].headers
    assert not p.key_set and _provider().key_set


async def test_the_key_never_appears_in_an_error(server):
    server(lambda r: httpx.Response(403, text="denied"))
    with pytest.raises(ValueError) as caught:
        await _collect(_provider(key="sk-secret"))
    assert "sk-secret" not in str(caught.value)


async def test_models_list_exists_and_context_length(server):
    # Given a server listing two models, one with a vLLM-style window
    models = {"data": [{"id": "m1", "max_model_len": 32768}, {"id": "m2"}]}
    seen = server(lambda r: httpx.Response(200, json=models))
    p = _provider()
    # Then the provider reads them in the shape the Settings page lists
    assert await p.is_available()
    assert await p.list_models() == [{"name": "m1", "size": 0}, {"name": "m2", "size": 0}]
    assert await p.model_exists("m2") and not await p.model_exists("m3")
    assert await p.get_context_length("m1") == 32768
    assert await p.get_context_length("m1") == 32768  # cached: no second request
    assert await p.get_context_length("m2") is None
    assert str(seen[0].url) == "http://llm.test/v1/models" and len(seen) == 6


async def test_an_unreachable_or_refusing_server_is_not_available(server):
    def down(request):
        raise httpx.ConnectError("refused")

    server(down)
    assert not await _provider().is_available()
    assert await _provider().list_models() == []
    server(lambda r: httpx.Response(401))
    assert not await _provider().is_available()


async def test_ping_says_whether_the_model_answered(server):
    seen = server(lambda r: httpx.Response(200, json={"choices": []}))
    assert await _provider().ping_model("m1") == (True, "")
    assert json.loads(seen[0].content)["max_tokens"] == 1
    server(lambda r: httpx.Response(404, text="no such model"))
    ok, err = await _provider().ping_model("m9")
    assert not ok and "404" in err

    def down(request):
        raise httpx.ConnectError("refused")

    server(down)
    assert await _provider().ping_model("m1") == (False, "refused")


async def test_structured_asks_for_the_schema_and_frames_reasoning(server):
    # Given a server that answers with reasoning and JSON
    answer = {
        "choices": [{"message": {"content": '{"a": 1}', "reasoning_content": "think"}}],
        "usage": {"prompt_tokens": 5, "completion_tokens": 2},
    }
    seen = server(lambda r: httpx.Response(200, json=answer))
    # When a structured call is made with a schema
    text, metrics = await _provider().generate_structured([], "sys", response_schema={"type": "object"})
    # Then the schema went out, and the reply comes back framed with its counts
    fmt = json.loads(seen[0].content)["response_format"]
    assert fmt == {"type": "json_schema", "json_schema": {"name": "answer", "schema": {"type": "object"}}}
    assert text == f'{THOUGHT_OPEN}think{THOUGHT_CLOSE}{{"a": 1}}'
    assert metrics == StreamMetrics(tokens_in=5, tokens_out=2, model="m1", schema_fallback=False)


async def test_structured_falls_back_to_json_mode_when_the_schema_is_refused(server):
    # Given a server that refuses json_schema
    def handler(request):
        fmt = json.loads(request.content)["response_format"]["type"]
        if fmt == "json_schema":
            return httpx.Response(400, text="unsupported")
        return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})

    seen = server(handler)
    # When a structured call is made
    text, metrics = await _provider().generate_structured([], "sys", response_schema={"type": "object"})
    # Then it asked again in JSON mode and says so
    assert len(seen) == 2 and text == "{}" and metrics is not None and metrics.schema_fallback


async def test_structured_raises_on_an_error_and_uses_json_mode_without_a_schema(server):
    seen = server(lambda r: httpx.Response(500, text="boom"))
    with pytest.raises(ValueError, match="500"):
        await _provider().generate_structured([], "sys", thinking_enabled=True)
    sent = json.loads(seen[0].content)
    assert sent["response_format"] == {"type": "json_object"} and sent["messages"][0]["content"].startswith("<|think|>")


async def test_embeddings_come_back_in_input_order(server):
    data = {"data": [{"index": 1, "embedding": [2.0]}, {"index": 0, "embedding": [1.0]}]}
    seen = server(lambda r: httpx.Response(200, json=data))
    assert await _provider().embed(["a", "b"], model="e") == [[1.0], [2.0]]
    assert str(seen[0].url) == "http://llm.test/v1/embeddings"
    assert await _provider().embed([], model="e") == []


async def test_embeddings_raise_rather_than_return_too_few(server):
    server(lambda r: httpx.Response(200, json={"data": [{"index": 0, "embedding": [1.0]}]}))
    with pytest.raises(ValueError, match="1 embeddings for 2"):
        await _provider().embed(["a", "b"], model="e")
    server(lambda r: httpx.Response(500, text="x"))
    with pytest.raises(ValueError, match="Embedding failed"):
        await _provider().embed(["a"], model="e")


async def test_chat_stream_yields_only_text(server):
    server(lambda r: httpx.Response(200, content=_sse({"choices": [{"delta": {"content": "ok"}}]})))
    assert [t async for t in _provider().chat_stream([], "sys")] == ["ok"]


def test_images_become_content_parts_before_the_text():
    # Given a history with a JPEG, a PNG, an unknown image and an old thought
    msgs = [
        {"role": "user", "content": "look", "images": ["/9j/AAA", "iVBORw", "zzz"]},
        {"role": "assistant", "content": f"{THOUGHT_OPEN}x{THOUGHT_CLOSE}seen", "thinking": "x"},
    ]
    # When it is shaped for chat completions
    out = to_openai_messages(msgs, "sys")
    # Then the images lead, typed by their bytes, and the old thought is gone
    parts = out[1]["content"]
    assert [p["image_url"]["url"][:22] for p in parts[:3]] == [
        "data:image/jpeg;base64",
        "data:image/png;base64,",
        "data:image/png;base64,",
    ]
    assert parts[3] == {"type": "text", "text": "look"}
    assert out[2] == {"role": "assistant", "content": "seen"}


def test_the_record_lists_only_the_options_sent():
    from app.services.llm.gateway import AIGateway

    params = LLMParams(temperature=0.7, top_p=0.9, top_k=40, thinking_enabled=True, num_ctx=8192)
    sent = AIGateway(provider=_provider())._sent_options(params)
    assert sent == {"temperature": 0.7, "top_p": 0.9, "think": True}
