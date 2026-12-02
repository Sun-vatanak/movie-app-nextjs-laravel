# Laravel API backend.
# The repo's backend/ folder holds this app's own code (not a full Laravel
# skeleton), so the image first creates a fresh Laravel project (v12), then
# overlays the backend/ code on top of it.
FROM php:8.2-cli

RUN apt-get update \
    && apt-get install -y --no-install-recommends git unzip libsqlite3-dev \
    && docker-php-ext-install pdo pdo_sqlite \
    && rm -rf /var/lib/apt/lists/*

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html

# Fresh Laravel skeleton (vendor, artisan, config, routes/web.php, ...)
RUN composer create-project laravel/laravel . --no-interaction --no-progress

# Overlay this app's code (models, controllers, migrations, seeders,
# routes/api.php, bootstrap/app.php, composer.json, .env.example, ...)
COPY backend/ ./

# Pull in anything the overlay's composer.json adds (Sanctum).
RUN composer update --no-interaction --no-progress

# SQLite database file lives in /data, which docker-compose mounts as a
# named volume - so your data survives container rebuilds.
RUN mkdir -p /data storage/app/public \
    && touch /data/database.sqlite \
    && chown -R www-data:www-data /data storage bootstrap/cache \
    && chmod -R 775 storage bootstrap/cache

COPY backend/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 8000
ENTRYPOINT ["docker-entrypoint.sh"]
CMD ["php", "artisan", "serve", "--host=0.0.0.0", "--port=8000"]
