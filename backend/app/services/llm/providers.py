"""
Which provider this server talks to (`LLM_PROVIDER`), and what an account may change about it.

One choice, never a fallback chain: a call that fails on the chosen server fails, and says so.

An account may override Ollama's address and model, and an OpenAI-compatible server's model,
in Settings › AI. Not that server's address: the server's API key goes with every request,
and an address an account could change is an address the key could be sent to.
"""

from ...config import settings
from ...models.user import User
from .base import LLMProvider
from .ollama import ollama_provider
from .openai_compat import openai_provider


def active_provider() -> LLMProvider:
    """The provider `LLM_PROVIDER` names."""
    return openai_provider if settings.llm_provider == "openai" else ollama_provider


def user_connection(user: User | None) -> tuple[str | None, str | None]:
    """(base_url, model) this account set for the active provider; None follows the server."""
    user_llm = ((user.settings or {}) if user else {}).get("llm", {})
    if settings.llm_provider == "openai":
        return None, user_llm.get("openai_model") or None
    return user_llm.get("ollama_url") or None, user_llm.get("ollama_model") or None
