"""LLM_PROVIDER picks one provider, and an account's overrides follow it."""

from types import SimpleNamespace

from app.config import settings
from app.services.codex import embeddings
from app.services.llm.gateway import AIGateway
from app.services.llm.ollama import ollama_provider
from app.services.llm.openai_compat import openai_provider
from app.services.llm.providers import active_provider, user_connection

ACCOUNT = SimpleNamespace(
    settings={"llm": {"ollama_url": "http://box:11434", "ollama_model": "gemma4:e4b", "openai_model": "qwen"}}
)


def test_ollama_is_the_default_and_keeps_its_account_overrides():
    # Given the default setting, then Ollama answers with the account's address and model
    assert settings.llm_provider == "ollama"
    assert active_provider() is ollama_provider and AIGateway().provider is ollama_provider
    assert user_connection(ACCOUNT) == ("http://box:11434", "gemma4:e4b")
    assert user_connection(None) == (None, None)


def test_openai_is_chosen_and_its_address_is_never_the_accounts(monkeypatch):
    # Given LLM_PROVIDER=openai
    monkeypatch.setattr(settings, "llm_provider", "openai")
    # Then the gateway talks to it, with the account's model but never an account's address,
    # since the server's key goes wherever the address points
    assert active_provider() is openai_provider and AIGateway().provider is openai_provider
    assert user_connection(ACCOUNT) == (None, "qwen")
    assert embeddings.embed_base_url_for(ACCOUNT) is None


def test_the_status_route_answers_for_the_chosen_provider(client, monkeypatch):
    # Given LLM_PROVIDER=openai and a server that is up without the model
    monkeypatch.setattr(settings, "llm_provider", "openai")

    async def up(base_url=None):
        return True

    async def missing(model, base_url=None):
        return False

    monkeypatch.setattr(openai_provider, "is_available", up)
    monkeypatch.setattr(openai_provider, "model_exists", missing)
    # When the status is asked
    got = client.get("/api/ollama/status?quick=true").json()
    # Then it names the provider and says the server does not offer the model
    assert got["provider"] == "openai" and got["base_url"] == openai_provider.base_url
    assert got["connected"] and not got["model_in_list"] and "OPENAI_MODEL" in got["error"]


def test_settings_say_the_provider_and_whether_a_key_is_set_never_the_key(client, test_user, monkeypatch):
    # Given an OpenAI-compatible server with a key
    from pydantic import SecretStr

    monkeypatch.setattr(settings, "llm_provider", "openai")
    monkeypatch.setattr(openai_provider, "api_key", SecretStr("sk-hidden"))
    # When the account chooses a model
    got = client.patch("/api/llm-settings", json={"openai_model": "qwen"})
    # Then the settings say which server, which model and that a key is set, and never the key
    body = got.json()
    assert body["provider"] == "openai" and body["openai_key_set"]
    assert body["effective_openai_model"] == "qwen" and test_user.settings["llm"]["openai_model"] == "qwen"
    assert "sk-hidden" not in got.text


def test_models_and_model_info_come_from_the_chosen_provider(client, monkeypatch):
    # Given LLM_PROVIDER=openai and a server offering one model with a known window
    monkeypatch.setattr(settings, "llm_provider", "openai")

    async def models(base_url=None):
        return [{"name": "qwen", "size": 0}]

    async def window(model, base_url=None):
        return 32768

    monkeypatch.setattr(openai_provider, "list_models", models)
    monkeypatch.setattr(openai_provider, "get_context_length", window)
    # Then the routes list its models and its model's window
    assert client.get("/api/ollama/models").json() == {"models": [{"name": "qwen", "size": 0}]}
    info = client.get("/api/ollama/model-info").json()
    assert info == {"model": openai_provider.model, "context_length": 32768}
