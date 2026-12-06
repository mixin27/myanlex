"""Explicit synchronous and asynchronous API clients; no automatic retries."""

from collections.abc import Sequence
from types import TracebackType
from typing import TypeVar

import httpx

from ._transport import Configuration, decode
from .errors import MyanLexRequestError
from .models import (
    BatchConvertItem,
    BatchItem,
    BatchResult,
    ConversionResult,
    DateFormatResult,
    DateParseResult,
    DetectionResult,
    HealthResult,
    Model,
    NormalizationResult,
    NumberFormatResult,
    NumberParseResult,
    OrthographyResult,
    SearchKeyResult,
    SyllabificationResult,
    TokenizationResult,
    TransliterationResult,
    WordSegmentationResult,
)

T = TypeVar("T", bound=Model)


def _search_key_options(
    from_encoding: str, unit: str, romanize: bool, validate_source: bool | None
) -> dict[str, object]:
    return {
        "from": from_encoding,
        "unit": unit,
        "romanize": romanize,
        **({} if validate_source is None else {"validateSource": validate_source}),
    }


class MyanLex:
    """Owns its HTTP client and supplied transport. Use a context manager."""

    def __init__(
        self,
        *,
        api_key: str,
        base_url: str = "https://api.myanlex.dev/v1",
        timeout: float = 30.0,
        transport: httpx.BaseTransport | None = None,
    ):
        self._config = Configuration(api_key, base_url, timeout)
        self._client = httpx.Client(
            timeout=timeout,
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    def close(self) -> None:
        self._client.close()

    def __enter__(self) -> "MyanLex":
        return self

    def __exit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        self.close()

    def _request(self, path: str, body: dict[str, object] | None, model: type[T]) -> T:
        if self._client.is_closed:
            raise MyanLexRequestError("closed")
        try:
            response = self._client.send(self._config.request(path, body))
        except httpx.TimeoutException:
            raise MyanLexRequestError("timeout") from None
        except httpx.HTTPError:
            raise MyanLexRequestError("transport_failure") from None
        try:
            return decode(response, model)
        finally:
            response.close()

    def health(self) -> HealthResult:
        return self._request("health", None, HealthResult)

    def detect(self, *, text: str) -> DetectionResult:
        return self._request("text/detect", {"text": text}, DetectionResult)

    def normalize(self, *, text: str) -> NormalizationResult:
        return self._request("text/normalize", {"text": text}, NormalizationResult)

    def convert(
        self,
        *,
        text: str,
        from_encoding: str,
        to_encoding: str,
        validate_source: bool | None = None,
    ) -> ConversionResult:
        return self._request(
            "text/convert",
            {
                "text": text,
                "from": from_encoding,
                "to": to_encoding,
                **(
                    {}
                    if validate_source is None
                    else {"validateSource": validate_source}
                ),
            },
            ConversionResult,
        )

    def syllabify(self, *, text: str) -> SyllabificationResult:
        return self._request("syllabify", {"text": text}, SyllabificationResult)

    def validate_orthography(self, *, text: str) -> OrthographyResult:
        return self._request("orthography/validate", {"text": text}, OrthographyResult)

    def transliterate(
        self, *, text: str, scheme: str = "ala-lc-2011"
    ) -> TransliterationResult:
        return self._request(
            "transliterate", {"text": text, "scheme": scheme}, TransliterationResult
        )

    def tokenize(self, *, text: str) -> TokenizationResult:
        return self._request("tokenize", {"text": text}, TokenizationResult)

    def segment(self, *, text: str) -> WordSegmentationResult:
        """Burmese word segmentation (POST /v1/segment)."""
        return self._request("segment", {"text": text}, WordSegmentationResult)

    def format_number(self, *, value: str, style: str) -> NumberFormatResult:
        """Write a decimal string in Burmese, style "digits" or "words"
        (POST /v1/numbers/format)."""
        return self._request(
            "numbers/format", {"value": value, "style": style}, NumberFormatResult
        )

    def parse_number(self, *, text: str) -> NumberParseResult:
        """Read a Burmese number; value is None if it is not one
        (POST /v1/numbers/parse)."""
        return self._request("numbers/parse", {"text": text}, NumberParseResult)

    def format_date(self, *, date: str, style: str) -> DateFormatResult:
        """Write an ISO date in Burmese, style "full", "long", "medium" or
        "short" (POST /v1/dates/format)."""
        return self._request(
            "dates/format", {"date": date, "style": style}, DateFormatResult
        )

    def parse_date(self, *, text: str) -> DateParseResult:
        """Read a Burmese date; value is None if it is not one
        (POST /v1/dates/parse)."""
        return self._request("dates/parse", {"text": text}, DateParseResult)

    def search_key(
        self,
        *,
        text: str,
        from_encoding: str = "unicode",
        unit: str = "syllable",
        romanize: bool = False,
        validate_source: bool | None = None,
    ) -> SearchKeyResult:
        """Search keys and terms for indexing and matching; key documents and
        queries with the same options (POST /v1/search-keys)."""
        return self._request(
            "search-keys",
            {
                "text": text,
                **_search_key_options(from_encoding, unit, romanize, validate_source),
            },
            SearchKeyResult,
        )

    def batch_syllabify(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[SyllabificationResult]:
        return self._request(
            "batch/syllabify",
            {"items": [item.model_dump() for item in items]},
            BatchResult[SyllabificationResult],
        )

    def batch_transliterate(
        self, *, items: Sequence[BatchItem], scheme: str = "ala-lc-2011"
    ) -> BatchResult[TransliterationResult]:
        return self._request(
            "batch/transliterate",
            {"items": [item.model_dump() for item in items], "scheme": scheme},
            BatchResult[TransliterationResult],
        )

    def batch_detect(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[DetectionResult]:
        return self._request(
            "batch/detect",
            {"items": [item.model_dump() for item in items]},
            BatchResult[DetectionResult],
        )

    def batch_normalize(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[NormalizationResult]:
        return self._request(
            "batch/normalize",
            {"items": [item.model_dump() for item in items]},
            BatchResult[NormalizationResult],
        )

    def batch_validate_orthography(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[OrthographyResult]:
        return self._request(
            "batch/validate",
            {"items": [item.model_dump() for item in items]},
            BatchResult[OrthographyResult],
        )

    def batch_tokenize(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[TokenizationResult]:
        return self._request(
            "batch/tokenize",
            {"items": [item.model_dump() for item in items]},
            BatchResult[TokenizationResult],
        )

    def batch_segment(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[WordSegmentationResult]:
        """Burmese word segmentation for many texts (POST /v1/batch/segment)."""
        return self._request(
            "batch/segment",
            {"items": [item.model_dump() for item in items]},
            BatchResult[WordSegmentationResult],
        )

    def batch_search_keys(
        self,
        *,
        items: Sequence[BatchItem],
        from_encoding: str = "unicode",
        unit: str = "syllable",
        romanize: bool = False,
        validate_source: bool | None = None,
    ) -> BatchResult[SearchKeyResult]:
        """Search keys for many texts with one set of options
        (POST /v1/batch/search-keys)."""
        return self._request(
            "batch/search-keys",
            {
                "items": [item.model_dump() for item in items],
                **_search_key_options(from_encoding, unit, romanize, validate_source),
            },
            BatchResult[SearchKeyResult],
        )

    def batch_convert(
        self, *, items: Sequence[BatchConvertItem]
    ) -> BatchResult[ConversionResult]:
        """Each item carries its own direction and optional source check."""
        return self._request(
            "batch/convert",
            {
                "items": [
                    item.model_dump(by_alias=True, exclude_none=True) for item in items
                ]
            },
            BatchResult[ConversionResult],
        )


class AsyncMyanLex:
    """Owns its HTTP client and supplied transport. Use a context manager."""

    def __init__(
        self,
        *,
        api_key: str,
        base_url: str = "https://api.myanlex.dev/v1",
        timeout: float = 30.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self._config = Configuration(api_key, base_url, timeout)
        self._client = httpx.AsyncClient(
            timeout=timeout,
            follow_redirects=False,
            trust_env=False,
            transport=transport,
        )

    async def aclose(self) -> None:
        await self._client.aclose()

    async def __aenter__(self) -> "AsyncMyanLex":
        return self

    async def __aexit__(
        self,
        exc_type: type[BaseException] | None,
        exc: BaseException | None,
        traceback: TracebackType | None,
    ) -> None:
        await self.aclose()

    async def _request(
        self, path: str, body: dict[str, object] | None, model: type[T]
    ) -> T:
        if self._client.is_closed:
            raise MyanLexRequestError("closed")
        try:
            response = await self._client.send(self._config.request(path, body))
        except httpx.TimeoutException:
            raise MyanLexRequestError("timeout") from None
        except httpx.HTTPError:
            raise MyanLexRequestError("transport_failure") from None
        try:
            return decode(response, model)
        finally:
            await response.aclose()

    async def health(self) -> HealthResult:
        return await self._request("health", None, HealthResult)

    async def detect(self, *, text: str) -> DetectionResult:
        return await self._request("text/detect", {"text": text}, DetectionResult)

    async def normalize(self, *, text: str) -> NormalizationResult:
        return await self._request(
            "text/normalize", {"text": text}, NormalizationResult
        )

    async def convert(
        self,
        *,
        text: str,
        from_encoding: str,
        to_encoding: str,
        validate_source: bool | None = None,
    ) -> ConversionResult:
        return await self._request(
            "text/convert",
            {
                "text": text,
                "from": from_encoding,
                "to": to_encoding,
                **(
                    {}
                    if validate_source is None
                    else {"validateSource": validate_source}
                ),
            },
            ConversionResult,
        )

    async def syllabify(self, *, text: str) -> SyllabificationResult:
        return await self._request("syllabify", {"text": text}, SyllabificationResult)

    async def validate_orthography(self, *, text: str) -> OrthographyResult:
        return await self._request(
            "orthography/validate", {"text": text}, OrthographyResult
        )

    async def transliterate(
        self, *, text: str, scheme: str = "ala-lc-2011"
    ) -> TransliterationResult:
        return await self._request(
            "transliterate", {"text": text, "scheme": scheme}, TransliterationResult
        )

    async def tokenize(self, *, text: str) -> TokenizationResult:
        return await self._request("tokenize", {"text": text}, TokenizationResult)

    async def segment(self, *, text: str) -> WordSegmentationResult:
        """Burmese word segmentation (POST /v1/segment)."""
        return await self._request("segment", {"text": text}, WordSegmentationResult)

    async def format_number(self, *, value: str, style: str) -> NumberFormatResult:
        """Write a decimal string in Burmese, style "digits" or "words"
        (POST /v1/numbers/format)."""
        return await self._request(
            "numbers/format", {"value": value, "style": style}, NumberFormatResult
        )

    async def parse_number(self, *, text: str) -> NumberParseResult:
        """Read a Burmese number; value is None if it is not one
        (POST /v1/numbers/parse)."""
        return await self._request("numbers/parse", {"text": text}, NumberParseResult)

    async def format_date(self, *, date: str, style: str) -> DateFormatResult:
        """Write an ISO date in Burmese, style "full", "long", "medium" or
        "short" (POST /v1/dates/format)."""
        return await self._request(
            "dates/format", {"date": date, "style": style}, DateFormatResult
        )

    async def parse_date(self, *, text: str) -> DateParseResult:
        """Read a Burmese date; value is None if it is not one
        (POST /v1/dates/parse)."""
        return await self._request("dates/parse", {"text": text}, DateParseResult)

    async def search_key(
        self,
        *,
        text: str,
        from_encoding: str = "unicode",
        unit: str = "syllable",
        romanize: bool = False,
        validate_source: bool | None = None,
    ) -> SearchKeyResult:
        """Search keys and terms for indexing and matching; key documents and
        queries with the same options (POST /v1/search-keys)."""
        return await self._request(
            "search-keys",
            {
                "text": text,
                **_search_key_options(from_encoding, unit, romanize, validate_source),
            },
            SearchKeyResult,
        )

    async def batch_syllabify(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[SyllabificationResult]:
        return await self._request(
            "batch/syllabify",
            {"items": [item.model_dump() for item in items]},
            BatchResult[SyllabificationResult],
        )

    async def batch_transliterate(
        self, *, items: Sequence[BatchItem], scheme: str = "ala-lc-2011"
    ) -> BatchResult[TransliterationResult]:
        return await self._request(
            "batch/transliterate",
            {"items": [item.model_dump() for item in items], "scheme": scheme},
            BatchResult[TransliterationResult],
        )

    async def batch_detect(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[DetectionResult]:
        return await self._request(
            "batch/detect",
            {"items": [item.model_dump() for item in items]},
            BatchResult[DetectionResult],
        )

    async def batch_normalize(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[NormalizationResult]:
        return await self._request(
            "batch/normalize",
            {"items": [item.model_dump() for item in items]},
            BatchResult[NormalizationResult],
        )

    async def batch_validate_orthography(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[OrthographyResult]:
        return await self._request(
            "batch/validate",
            {"items": [item.model_dump() for item in items]},
            BatchResult[OrthographyResult],
        )

    async def batch_tokenize(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[TokenizationResult]:
        return await self._request(
            "batch/tokenize",
            {"items": [item.model_dump() for item in items]},
            BatchResult[TokenizationResult],
        )

    async def batch_segment(
        self, *, items: Sequence[BatchItem]
    ) -> BatchResult[WordSegmentationResult]:
        """Burmese word segmentation for many texts (POST /v1/batch/segment)."""
        return await self._request(
            "batch/segment",
            {"items": [item.model_dump() for item in items]},
            BatchResult[WordSegmentationResult],
        )

    async def batch_search_keys(
        self,
        *,
        items: Sequence[BatchItem],
        from_encoding: str = "unicode",
        unit: str = "syllable",
        romanize: bool = False,
        validate_source: bool | None = None,
    ) -> BatchResult[SearchKeyResult]:
        """Search keys for many texts with one set of options
        (POST /v1/batch/search-keys)."""
        return await self._request(
            "batch/search-keys",
            {
                "items": [item.model_dump() for item in items],
                **_search_key_options(from_encoding, unit, romanize, validate_source),
            },
            BatchResult[SearchKeyResult],
        )

    async def batch_convert(
        self, *, items: Sequence[BatchConvertItem]
    ) -> BatchResult[ConversionResult]:
        """Each item carries its own direction and optional source check."""
        return await self._request(
            "batch/convert",
            {
                "items": [
                    item.model_dump(by_alias=True, exclude_none=True) for item in items
                ]
            },
            BatchResult[ConversionResult],
        )
