"""
The model server's connectivity: connection test, model listing, context window.

The paths say Ollama for history; they answer for whichever provider `LLM_PROVIDER` chose,
and `provider` in the status says which.
"""

from fastapi import APIRouter, Depends

from ..auth.dependencies import get_current_user
from ..models.user import User
from ..services.llm.base import LLMProvider
from ..services.llm.providers import active_provider, user_connection

router = APIRouter()


def _user_config(user: User) -> tuple[LLMProvider, str, str]:
    """(provider, url, model) for this user — falls back to server defaults."""
    provider = active_provider()
    url, model = user_connection(user)
    return provider, url or provider.base_url, model or provider.model


def _not_listed(provider: LLMProvider, model: str, url: str) -> str:
    if provider.name == "openai":
        return f"Model '{model}' is not offered by the server at {url}. Check OPENAI_MODEL or the model name."
    return f"Model '{model}' not found in Ollama. Run: ollama pull {model}"


@router.get("/ollama/status")
async def ollama_status(quick: bool = False, current_user: User = Depends(get_current_user)):
    """Test connectivity to the model server using the user's configured URL and model.

    Checks three things in sequence:
      1. The server is reachable
      2. The configured model is in its list
      3. A minimal 1-token request to the model succeeds

    `quick` stops after the second (doc 30 D4): the "Set up the Assistant" card asks often and
    must not load a model into memory to find out whether one is there.
    """
    provider, url, model = _user_config(current_user)
    connected = await provider.is_available(base_url=url)
    model_in_list = False
    model_responsive = False
    error: str | None = None

    if connected:
        model_in_list = await provider.model_exists(model, base_url=url)
        if model_in_list and quick:
            model_responsive = True
        elif model_in_list:
            model_responsive, err = await provider.ping_model(model, base_url=url)
            if not model_responsive:
                error = err
        else:
            error = _not_listed(provider, model, url)

    return {
        "provider": provider.name,
        "connected": connected,
        "model": model,
        "model_available": model_responsive,
        "model_in_list": model_in_list,
        "error": error,
        "base_url": url,
    }


@router.get("/ollama/models")
async def ollama_models(current_user: User = Depends(get_current_user)):
    """List models the user's configured model server offers."""
    provider, url, _ = _user_config(current_user)
    return {"models": await provider.list_models(base_url=url)}


@router.get("/ollama/model-info")
async def ollama_model_info(current_user: User = Depends(get_current_user)):
    """Return the active model name and its context window size."""
    provider, url, model = _user_config(current_user)
    context_length = await provider.get_context_length(model, base_url=url)
    return {"model": model, "context_length": context_length}
