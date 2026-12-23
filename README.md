# Небо · прогноз погоды

Стоит ли брать зонт на прогулку и когда лучше выйти из дома? «Небо» показывает температуру и вероятность осадков на ближайшие 24 часа. На той же странице можно сравнить семь дней и узнать время заката.

**Python 3.12 · Django 5.2 · JavaScript · SVG · Open-Meteo**

[Быстрый запуск](#запуск) · [Поиск и избранное](#поиск-и-избранное) · [Устройство проекта](#устройство-проекта)

![Прогноз для Минска с почасовым графиком, избранными городами и температурой на неделю](docs/screenshots/forecast.jpg)

На снимке показаны данные Open-Meteo на момент запуска. Все даты и часы относятся к выбранному городу.

## Как читать прогноз

- **Сейчас.** Рядом с температурой видны состояние неба, ветер, влажность и температура по ощущениям.
- **По часам.** Синяя линия показывает изменение температуры. Проценты под графиком обозначают вероятность осадков. Стрелки перелистывают часы в пределах суток.
- **На неделю.** Каждая полоска соединяет минимум и максимум дня. Положение полосок на общей шкале помогает быстро найти более тёплый день.
- **Световой день.** Точка на дуге показывает, какая часть времени между восходом и закатом уже прошла.

## Поиск и избранное

Введите хотя бы две буквы. Например, запрос «Брест» позволяет выбрать между городами в Беларуси и Франции. Стрелки ↑ и ↓ перемещают выделение, Enter открывает прогноз, Esc закрывает список.

![Результаты поиска Бреста с областью и страной](docs/screenshots/search.jpg)

Нажмите звезду, чтобы закрепить место. При следующем визите откроется последний выбранный город. Избранное и выбор °C или °F хранятся в этом браузере. Приложение читает и прежний список названий городов.

<details>
<summary><strong>Открыть мобильный вариант</strong></summary>

На узком экране видны пять часов за раз. Недельная шкала расположена ниже графика.

<img src="docs/screenshots/weather-mobile.jpg" alt="Полная страница прогноза на экране шириной 390 пикселей" width="310">
</details>

## Запуск

Понадобятся Python 3.12 и доступ к интернету для запросов погоды. Для локальной демонстрации ключ API не нужен. Команды для macOS и Linux выполняются из корня проекта.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python site_weather/manage.py migrate
python site_weather/manage.py runserver 127.0.0.1:8001
```

Откройте [127.0.0.1:8001](http://127.0.0.1:8001/). По умолчанию выбран Минск. В Windows активируйте окружение командой `.venv\Scripts\Activate.ps1` в PowerShell.

## Устройство проекта

Браузер обращается к двум маршрутам Django. Сервер проверяет параметры и ответ провайдера, ограничивает время ожидания и временно сохраняет успешные результаты в памяти процесса.

| Запрос | Что возвращает | Срок кеширования |
| --- | --- | --- |
| `GET /api/cities/?q=Брест` | До шести мест с регионом, страной и координатами | 1 час |
| `GET /api/forecast/?lat=53.9002&lon=27.5665` | Текущие условия, часы и семь дней | 10 минут |

Неверные входные данные возвращают `400`. Если поставщик недоступен, сервер отвечает `502`, а на странице появляется кнопка «Повторить». При быстрой смене города браузер отменяет предыдущий запрос.

- [Серверные представления](site_weather/weather_app/views.py)
- [Интерфейс, график и сохранение настроек](site_weather/weather_app/static/js/script.js)
- [Тесты без внешних запросов](site_weather/weather_app/tests.py)

```bash
python site_weather/manage.py check
python site_weather/manage.py test weather_app --pythonpath=site_weather
```

### Настройки

Для разработки по умолчанию используется SQLite. Для PostgreSQL установите `python -m pip install -r requirements-postgres.txt` и задайте переменные `POSTGRES_*` из [шаблона](site_weather/.env.example) в `site_weather/.env` до миграций.

При `DEBUG=False` укажите постоянный `SECRET_KEY` и разрешённые хосты `ALLOWED_HOSTS`. Для локального режима ключ создаётся при запуске процесса. Не добавляйте `.env` в Git.

### Данные и материалы

[Прогноз](https://open-meteo.com/en/docs) и [поиск мест](https://open-meteo.com/en/docs/geocoding-api) предоставляет Open-Meteo. Бесплатный API предназначен для некоммерческого использования. Для других сценариев проверьте [условия сервиса](https://open-meteo.com/en/terms).

[Фоновая фотография](https://images.unsplash.com/photo-1519681393784-d120267933ba) используется по [лицензии Unsplash](https://unsplash.com/license). [Manrope](site_weather/weather_app/static/fonts/LICENSE) поставляется локально по SIL Open Font License.

<details>
<summary>English overview</summary>

Nebo is a responsive weather dashboard built with Django and vanilla JavaScript. Search for a town by region and country, save places locally, and compare hourly rainfall probabilities and daily temperature ranges. The Django API caches Open-Meteo responses and returns local times for the selected city. Run the setup commands above and open [localhost:8001](http://localhost:8001/).
</details>
