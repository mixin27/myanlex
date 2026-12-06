import asyncio
import json
import unittest
from pathlib import Path

import httpx

from myanlex import (
    AsyncMyanLex,
    BatchConvertItem,
    BatchItem,
    MyanLex,
    MyanLexApiError,
    MyanLexRequestError,
)
from myanlex._transport import retry_after

NORMAL = {"input": "က😀", "output": "က😀", "changed": False, "profile": "unicode-nfc"}


class ClientTests(unittest.TestCase):
    def client(self, handler):
        client = MyanLex(
            api_key="secret",
            base_url="http://localhost:3000/prefix/v1",
            transport=httpx.MockTransport(handler),
        )
        self.addCleanup(client.close)
        return client

    def test_headers_path_cookies_and_health(self):
        seen = []

        def handle(request):
            seen.append(request)
            if request.method == "GET":
                return httpx.Response(200, json={"status": "ok", "version": "1"})
            return httpx.Response(
                200, json=NORMAL, headers={"Set-Cookie": "private=value"}
            )

        client = self.client(handle)
        client.normalize(text="က😀")
        client.normalize(text="က😀")
        client.health()
        self.assertEqual(
            str(seen[0].url), "http://localhost:3000/prefix/v1/text/normalize"
        )
        self.assertEqual(seen[0].headers["Authorization"], "Bearer secret")
        self.assertEqual(json.loads(seen[0].content), {"text": "က😀"})
        self.assertNotIn("cookie", seen[1].headers)
        self.assertNotIn("authorization", seen[2].headers)
        self.assertEqual(seen[0].extensions["timeout"]["read"], 30)

    def test_segment_words(self):
        seen = []

        def handle(request):
            seen.append(request)
            return httpx.Response(
                200,
                json={
                    "input": "က",
                    "profile": "burmese-words-myword-v1",
                    "words": [
                        {
                            "kind": "word",
                            "text": "က",
                            "start": 0,
                            "end": 1,
                            "syllables": 1,
                        }
                    ],
                },
            )

        result = self.client(handle).segment(text="က")
        self.assertEqual(str(seen[0].url), "http://localhost:3000/prefix/v1/segment")
        self.assertEqual(json.loads(seen[0].content), {"text": "က"})
        self.assertEqual(result.profile, "burmese-words-myword-v1")
        self.assertEqual(result.words[0].syllables, 1)
        self.assertEqual(result.words[0].kind, "word")

    def test_search_keys(self):
        seen = []
        result_json = {
            "input": "၀န်",
            "profile": "burmese-search-keys-v1",
            "text": "၀န်",
            "from": "unicode",
            "unit": "word",
            "key": "ဝန်",
            "romanized": "wun",
            "terms": [
                {
                    "text": "၀န်",
                    "start": 0,
                    "end": 3,
                    "kind": "word",
                    "key": "ဝန်",
                    "romanized": "wun",
                }
            ],
        }

        def handle(request):
            seen.append(request)
            if request.url.path.endswith("/batch/search-keys"):
                return httpx.Response(
                    200,
                    json={
                        "results": [{"id": "a", "success": True, "result": result_json}]
                    },
                )
            return httpx.Response(200, json=result_json)

        client = self.client(handle)
        result = client.search_key(text="၀န်", unit="word", romanize=True)
        self.assertEqual(
            str(seen[0].url), "http://localhost:3000/prefix/v1/search-keys"
        )
        self.assertEqual(
            json.loads(seen[0].content),
            {"text": "၀န်", "from": "unicode", "unit": "word", "romanize": True},
        )
        self.assertEqual(result.from_encoding, "unicode")
        self.assertEqual(result.terms[0].romanized, "wun")
        batch = client.batch_search_keys(
            items=[BatchItem(id="a", text="၀န်")],
            from_encoding="zawgyi",
            validate_source=True,
        )
        self.assertEqual(
            json.loads(seen[1].content),
            {
                "items": [{"id": "a", "text": "၀န်"}],
                "from": "zawgyi",
                "unit": "syllable",
                "romanize": False,
                "validateSource": True,
            },
        )
        self.assertEqual(batch.results[0].result.key, "ဝန်")

    def test_numbers_and_dates(self):
        seen = []
        replies = [
            {
                "value": "15",
                "style": "words",
                "profile": "burmese-numbers-v1",
                "output": "ဆယ့်ငါး",
            },
            {
                "input": "x",
                "profile": "burmese-numbers-v1",
                "value": None,
                "form": None,
            },
            {
                "date": "2026-12-04",
                "style": "long",
                "profile": "burmese-gregorian-dates-v1",
                "output": "၂၀၂၆ ဒီဇင်ဘာ ၄",
            },
            {
                "input": "၂၀၂၆ ဒီ ၄",
                "profile": "burmese-gregorian-dates-v1",
                "value": "2026-12-04",
            },
        ]

        def handle(request):
            seen.append(request)
            return httpx.Response(200, json=replies[len(seen) - 1])

        client = self.client(handle)
        self.assertEqual(
            client.format_number(value="15", style="words").output, "ဆယ့်ငါး"
        )
        parsed = client.parse_number(text="x")
        self.assertIsNone(parsed.value)
        self.assertIsNone(parsed.form)
        self.assertEqual(
            client.format_date(date="2026-12-04", style="long").output,
            "၂၀၂၆ ဒီဇင်ဘာ ၄",
        )
        self.assertEqual(client.parse_date(text="၂၀၂၆ ဒီ ၄").value, "2026-12-04")
        contract = (
            Path(__file__).resolve().parents[3] / "openapi" / "openapi.yaml"
        ).read_text("utf-8")
        paths = [request.url.path.removeprefix("/prefix/v1") for request in seen]
        self.assertEqual(
            paths,
            ["/numbers/format", "/numbers/parse", "/dates/format", "/dates/parse"],
        )
        for path in paths:
            self.assertIn(f"  {path}:\n    post:", contract)
        self.assertEqual(json.loads(seen[0].content), {"value": "15", "style": "words"})
        self.assertEqual(
            json.loads(seen[2].content), {"date": "2026-12-04", "style": "long"}
        )

    def test_batch_routes(self):
        seen = []

        def handle(request):
            seen.append(request)
            return httpx.Response(200, json={"results": []})

        client = self.client(handle)
        items = [BatchItem(id="a", text="က")]
        client.batch_detect(items=items)
        client.batch_normalize(items=items)
        client.batch_validate_orthography(items=items)
        client.batch_tokenize(items=items)
        client.batch_segment(items=items)
        client.batch_convert(
            items=[
                BatchConvertItem(
                    id="a", text="က", from_encoding="zawgyi", to_encoding="unicode"
                ),
                BatchConvertItem(
                    id="b",
                    text="က",
                    from_encoding="unicode",
                    to_encoding="zawgyi",
                    validate_source=True,
                ),
            ]
        )
        contract = (
            Path(__file__).resolve().parents[3] / "openapi" / "openapi.yaml"
        ).read_text("utf-8")
        paths = [request.url.path.removeprefix("/prefix/v1") for request in seen]
        self.assertEqual(
            paths,
            [
                "/batch/detect",
                "/batch/normalize",
                "/batch/validate",
                "/batch/tokenize",
                "/batch/segment",
                "/batch/convert",
            ],
        )
        for path in paths:
            self.assertIn(f"  {path}:\n    post:", contract)
        self.assertEqual(
            json.loads(seen[-1].content)["items"],
            [
                {"id": "a", "text": "က", "from": "zawgyi", "to": "unicode"},
                {
                    "id": "b",
                    "text": "က",
                    "from": "unicode",
                    "to": "zawgyi",
                    "validateSource": True,
                },
            ],
        )

    def test_convert_optional_flag_and_aliases(self):
        bodies = []

        def handle(request):
            bodies.append(json.loads(request.content))
            return httpx.Response(
                200, json={**NORMAL, "from": "unicode", "to": "zawgyi"}
            )

        client = self.client(handle)
        for flag in (None, False, True):
            result = client.convert(
                text="က",
                from_encoding="unicode",
                to_encoding="zawgyi",
                validate_source=flag,
            )
            self.assertEqual(result.from_encoding, "unicode")
        self.assertNotIn("validateSource", bodies[0])
        self.assertIs(bodies[1]["validateSource"], False)
        self.assertIs(bodies[2]["validateSource"], True)

    def test_error_status_metadata_and_no_retry(self):
        calls = []

        def handle(request):
            calls.append(request)
            return httpx.Response(
                429,
                headers={"Retry-After": "12"},
                json={
                    "status": 200,
                    "code": "rate_limited",
                    "requestId": "id",
                    "detail": "secret",
                },
            )

        with self.assertRaises(MyanLexApiError) as error:
            self.client(handle).normalize(text="private")
        self.assertEqual(error.exception.status, 429)
        self.assertEqual(error.exception.code, "rate_limited")
        self.assertEqual(error.exception.request_id, "id")
        self.assertEqual(error.exception.retry_after_seconds, 12)
        self.assertNotIn("secret", repr(error.exception))
        self.assertEqual(len(calls), 1)

    def test_redirect_and_non_json_error(self):
        for status in (302, 401, 500):
            with (
                self.subTest(status=status),
                self.assertRaises(MyanLexApiError) as error,
            ):
                self.client(
                    lambda r: httpx.Response(
                        status,
                        text="private",
                        headers={"Location": "https://elsewhere.test"},
                    )
                ).health()
            self.assertEqual(error.exception.status, status)

    def test_invalid_success_responses(self):
        for response in (
            httpx.Response(200, text="private"),
            httpx.Response(200, json={**NORMAL, "changed": "false"}),
            httpx.Response(200, json=[]),
            httpx.Response(
                200, content=b"{", headers={"content-type": "application/json"}
            ),
        ):
            with (
                self.subTest(response=response),
                self.assertRaises(MyanLexRequestError) as error,
            ):
                self.client(lambda r: response).normalize(text="private")
            self.assertEqual(error.exception.kind, "invalid_response")

    def test_timeout_transport_and_closed(self):
        for exception, kind in (
            (httpx.ReadTimeout("secret"), "timeout"),
            (httpx.ConnectError("secret"), "transport_failure"),
        ):

            def handle(request):
                raise exception

            with self.assertRaises(MyanLexRequestError) as error:
                self.client(handle).normalize(text="private")
            self.assertEqual(error.exception.kind, kind)
            self.assertNotIn("secret", str(error.exception))
        client = self.client(lambda r: httpx.Response(200, json=NORMAL))
        client.close()
        with self.assertRaises(MyanLexRequestError) as error:
            client.normalize(text="private")
        self.assertEqual(error.exception.kind, "closed")

    def test_configuration(self):
        for url in (
            "http://example.com/v1",
            "https://user:secret@example.com",
            "https://example.com?key=a",
            "https://example.com#x",
            "https://example.com\n",
            "https://",
            "https://example.com:bad",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                MyanLex(api_key="secret", base_url=url)
        for key in ("", "has space", "x\ny", "မြန်မာ"):
            with self.assertRaises(ValueError):
                MyanLex(api_key=key)
        for timeout in (0, -1, float("inf"), float("nan"), True):
            with self.assertRaises(ValueError):
                MyanLex(api_key="secret", timeout=timeout)

    def test_batch_partial_failure_and_surrogate(self):
        def handle(request):
            self.assertEqual(json.loads(request.content)["items"][1]["text"], "\ud800")
            return httpx.Response(
                200,
                json={
                    "results": [
                        {
                            "id": "a",
                            "success": True,
                            "result": {
                                "input": "က😀",
                                "profile": "future",
                                "segments": [
                                    {
                                        "kind": "future",
                                        "text": "😀",
                                        "start": 1,
                                        "end": 2,
                                    }
                                ],
                            },
                        },
                        {
                            "id": "b",
                            "success": False,
                            "error": {"code": "invalid_unicode", "message": "Invalid"},
                        },
                    ]
                },
            )

        result = self.client(handle).batch_syllabify(
            items=[BatchItem(id="a", text="က😀"), BatchItem(id="b", text="\ud800")]
        )
        self.assertEqual(result.results[0].result.segments[0].end, 2)
        self.assertFalse(result.results[1].success)
        self.assertIsInstance(result.results, tuple)

    def test_retry_after(self):
        self.assertEqual(retry_after("Wed, 21 Oct 2015 07:28:00 GMT"), 0)
        for value in (None, "invalid", "-1", "1.5"):
            self.assertIsNone(retry_after(value))


class AsyncTests(unittest.IsolatedAsyncioTestCase):
    async def test_async_and_close(self):
        async with AsyncMyanLex(
            api_key="secret",
            transport=httpx.MockTransport(lambda r: httpx.Response(200, json=NORMAL)),
        ) as client:
            self.assertEqual((await client.normalize(text="က😀")).output, "က😀")
        with self.assertRaises(MyanLexRequestError):
            await client.normalize(text="က😀")

    async def test_cancellation(self):
        started = asyncio.Event()

        async def handle(request):
            started.set()
            await asyncio.Event().wait()

        async with AsyncMyanLex(
            api_key="secret", transport=httpx.MockTransport(handle)
        ) as client:
            task = asyncio.create_task(client.normalize(text="private"))
            await started.wait()
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
