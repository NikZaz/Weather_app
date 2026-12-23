from datetime import date, datetime
from hashlib import sha256
from math import isfinite

import requests
from django.core.cache import cache
from django.http import JsonResponse
from django.shortcuts import render
from django.views.decorators.http import require_GET

GEOCODER = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"
CURRENT = (
    "temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,relative_humidity_2m"
)
HOURLY = "temperature_2m,weather_code,is_day,precipitation_probability"
DAILY = "weather_code,temperature_2m_min,temperature_2m_max,sunrise,sunset,precipitation_probability_max"
UPSTREAM_ERRORS = (
    requests.RequestException,
    KeyError,
    TypeError,
    ValueError,
    IndexError,
    AttributeError,
)


def index_view(request):
    return render(request, "index.html")


def fetch(url, **params):
    response = requests.get(url, params=params, timeout=(3.05, 7))
    response.raise_for_status()
    data = response.json()
    if not isinstance(data, dict) or data.get("error"):
        raise ValueError("Unexpected provider response")
    return data


def coordinate(value, limit):
    number = float(value)
    if not -limit <= number <= limit:
        raise ValueError("Invalid coordinate")
    return round(number, 4)


@require_GET
def cities(request):
    query = request.GET.get("q", "").strip()
    if not 2 <= len(query) <= 100:
        return JsonResponse({"error": "Введите от 2 до 100 символов."}, status=400)
    key = "geo:" + sha256(query.casefold().encode()).hexdigest()
    places = cache.get(key)
    if places is None:
        try:
            data = fetch(GEOCODER, name=query, count=6, language="ru")
            places = [
                {
                    "name": row["name"],
                    "country": row.get("country", ""),
                    "region": row.get("admin1", ""),
                    "lat": coordinate(row["latitude"], 90),
                    "lon": coordinate(row["longitude"], 180),
                }
                for row in data.get("results", [])
            ]
        except UPSTREAM_ERRORS:
            return JsonResponse(
                {"error": "Сервис поиска недоступен. Попробуйте ещё раз."}, status=502
            )
        cache.set(key, places, 3600)
    return JsonResponse({"results": places})


def validate(data):
    current = data["current"]
    datetime.fromisoformat(current["time"])
    for field in CURRENT.split(","):
        if not isfinite(current[field]):
            raise ValueError(field)
    for group, fields in (("daily", DAILY), ("hourly", HOURLY)):
        series = data[group]
        size = len(series["time"])
        if size < (7 if group == "daily" else 24):
            raise ValueError("Incomplete forecast")
        for value in series["time"]:
            (date if group == "daily" else datetime).fromisoformat(value)
        for field in fields.split(","):
            if len(series[field]) != size:
                raise ValueError(field)
            for value in series[field]:
                if value is None and (
                    field.startswith("precipitation") or field in ("sunrise", "sunset")
                ):
                    continue
                if field in ("sunrise", "sunset"):
                    datetime.fromisoformat(value)
                elif not isfinite(value):
                    raise ValueError(field)


@require_GET
def forecast(request):
    try:
        lat = coordinate(request.GET.get("lat"), 90)
        lon = coordinate(request.GET.get("lon"), 180)
    except (TypeError, ValueError):
        return JsonResponse({"error": "Выберите город из списка."}, status=400)
    key = f"forecast:{lat}:{lon}"
    data = cache.get(key)
    if data is None:
        try:
            data = fetch(
                FORECAST,
                latitude=lat,
                longitude=lon,
                current=CURRENT,
                hourly=HOURLY,
                daily=DAILY,
                forecast_days=7,
                wind_speed_unit="ms",
                timezone="auto",
            )
            validate(data)
        except UPSTREAM_ERRORS:
            return JsonResponse(
                {"error": "Прогноз временно недоступен. Попробуйте ещё раз."}, status=502
            )
        cache.set(key, data, 600)
    return JsonResponse(data)
