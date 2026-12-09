"""Language generation contract independent of retrieval and persistence."""

from abc import ABC, abstractmethod


class LLMProvider(ABC):
    """Generate an answer using explicit system and user prompts."""

    @abstractmethod
    def generate(self, system_prompt: str, user_prompt: str) -> str:
        """Return generated text or raise a provider exception."""
