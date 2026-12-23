from unittest.mock import patch

import requests
from django.core.cache import cache
from django.test import SimpleTestCase

from .views import CURRENT, DAILY, HOURLY


def sample():
    now = "2026-10-01T03:00"
    return {
        "current": {"time": now, **dict.fromkeys(CURRENT.split(","), 1)},
        "hourly": {"time": [now] * 24, **dict.fromkeys(HOURLY.split(","), [4] * 24)},
        "daily": {
            "time": [now[:10]] * 7,
            **dict.fromkeys(DAILY.split(","), [1] * 7),
            "sunrise": [now] * 7,
            "sunset": [None] * 7,
        },
    }


@patch("weather_app.views.requests.get")
class WeatherTests(SimpleTestCase):
    def setUp(self):
        cache.clear()
        self.url = "/api/forecast/?lat=53.9&lon=27.5665"

    def test_start(self, get):
        self.assertContains(self.client.get("/"), "Небо")
        get.assert_not_called()

    def test_ambiguous_places_and_cache(self, get):
        get.return_value.json.return_value = {
            "results": [
                {"name": "Минск", "country": label, "latitude": lat, "longitude": 27.5}
                for label, lat in [("Беларусь", 53.9), ("Россия", 57.09)]
            ]
        }
        for q in ["Минск", "МИНСК "]:
            data = self.client.get("/api/cities/", {"q": q}).json()
            self.assertEqual([p["country"] for p in data["results"]], ["Беларусь", "Россия"])
        self.assertEqual(get.call_count, 1)

    def test_invalid_requests_do_not_reach_provider(self, get):
        for query in ["", "?lat=91&lon=0", "?lat=0&lon=-181", "?lat=NaN&lon=3"]:
            self.assertEqual(self.client.get("/api/forecast/" + query).status_code, 400)
        self.assertEqual(self.client.get("/api/cities/?q=x").status_code, 400)
        self.assertEqual(self.client.post(self.url).status_code, 405)
        get.assert_not_called()

    def test_empty_search(self, get):
        get.return_value.json.return_value = {}
        self.assertEqual(self.client.get("/api/cities/?q=abc").json(), {"results": []})

    def test_forecast_cached_in_local_time(self, get):
        get.return_value.json.return_value = sample()
        for _ in range(2):
            self.assertEqual(self.client.get(self.url).json(), sample())
        self.assertEqual(get.call_count, 1)
        self.assertEqual(get.call_args.kwargs["params"]["timezone"], "auto")
        self.assertEqual(get.call_args.kwargs["params"]["wind_speed_unit"], "ms")
        self.assertIn("timeout", get.call_args.kwargs)

    def test_retry_after_failure(self, get):
        get.return_value.json.side_effect = [requests.Timeout(), {}, sample()]
        for status in [502, 502, 200]:
            self.assertEqual(self.client.get(self.url).status_code, status)

    def test_incomplete_series(self, get):
        data = sample()
        data["daily"]["temperature_2m_min"] = []
        get.return_value.json.return_value = data
        self.assertEqual(self.client.get(self.url).status_code, 502)
