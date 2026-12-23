from django.contrib import admin
from django.urls import path

from weather_app import views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", views.index_view, name="index.html"),
    path("api/cities/", views.cities, name="cities"),
    path("api/forecast/", views.forecast, name="forecast"),
]
