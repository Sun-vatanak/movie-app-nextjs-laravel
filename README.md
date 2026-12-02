# Movieflix — Next.js + Laravel Movie App

A clean, Netflix-style movie browsing app.

- **Frontend:** Next.js 14 (App Router, TypeScript) in `frontend/`
- **Backend:** PHP Laravel 11 API in `backend/` — movies stored in a database,
  served as JSON at `/api/movies`
- **UI/UX:** dark theme, responsive grid, live search, genre filter chips,
  movie detail dialog, and a My List button. Big tap targets, clear empty
  state, keyboard-focus styles, and a mobile-friendly layout.

The frontend talks to the Laravel API. If the API is not running, the
frontend falls back to built-in sample data so the UI always works.

## Run with Docker (SQLite storage)

The easiest way to run everything — frontend, backend, and database:

```bash
docker compose up --build
```

- App: http://localhost:3000 · API: http://localhost:8000/api/movies
- The database is **SQLite**. Its file lives in the Docker named volume
  `sqlite_data` (mounted at `/data` in the backend container), together
  with the app's `.env`/key. Uploaded posters and videos live in the
  `uploads_data` volume. Data is **kept** across `docker compose down`
  and rebuilds.
- First start runs the migrations and seeds the demo movies, plans and
  demo accounts automatically.
- ⚠️ `docker compose down -v` deletes the volumes — that erases the
  database and all uploads. Use plain `docker compose down` normally.

## Users, admin, subscription plans & payments

- **Users** register with an **email verification code**: enter name,
  email and password, the backend emails a 6-digit code (valid 10
  minutes), and the account is created only after the code is entered.
  For real email delivery set `MAIL_MAILER=smtp` + credentials in
  `backend/.env`; in local dev (`MAIL_MAILER=log`) the code is also
  shown on screen so the flow can be tested without an email server.
  Users can log in (`/login`), and on `/account` they can **update
  their name/email** and **change their password** (current password
  required; changing it signs out other devices). Auth uses Laravel
  Sanctum tokens. Demo accounts (seeded, local only; they skip the
  code step):
  - Admin: `admin@movieflix.test` / `password`
  - User: `user@movieflix.test` / `password`
- **Admins** (`role = admin`) get an admin dashboard at `/admin` with
  counts of users, movies, active subscriptions and revenue, a movie
  manager (list all movies, add/edit/delete), and a movie upload form:
  the poster can be an uploaded image file (jpg/png/webp, max 5 MB,
  stored on Laravel's public disk — run `php artisan storage:link` once)
  or a pasted image URL. Admins can also **upload a video file**
  (mp4/webm/mov, max 200 MB — for larger files also raise
  `upload_max_filesize` and `post_max_size` in php.ini) or paste a
  video URL; movies with a video show a player in the detail popup so
  users can watch. Admin API routes live under `/api/admin/…`,
  protected by an admin middleware.
- **Subscription plans** (`/pricing`): Basic $0, Standard $7.99/mo,
  Premium $12.99/mo — stored in the `plans` table, one active
  subscription per user, with `subscriptions` and `payments` records.
- **Payments are in TEST (mock) mode by default:** subscribing marks the
  payment `paid` without charging a real card, so the whole flow can be
  tested. For real money, set `PAYMENT_PROVIDER=stripe` + `STRIPE_SECRET`
  and complete the Stripe Checkout branch in
  `backend/app/Services/PaymentService.php` — confirm payments from
  Stripe's webhook, never from the browser.

## Run the backend (Laravel)

> The `backend/` folder contains the app's own code (model, controller,
> routes, migration, seeders, config). Drop these files into a fresh
> Laravel 11 project, or create the project around them:

```bash
composer create-project laravel/laravel backend-app
# copy the contents of backend/ into backend-app/ (overwrite when asked)
cd backend-app
cp .env.example .env
php artisan key:generate
touch database/database.sqlite   # when using the default SQLite setup
php artisan migrate --seed
php artisan serve                # API at http://localhost:8000/api/movies
```

Check it: open http://localhost:8000/api/movies in your browser — you
should see the movies as JSON. Search works too:
`/api/movies?search=batman` and `/api/movies?genre=Action`

## Run the frontend (Next.js)

```bash
cd frontend
cp .env.local.example .env.local
npm install
npm run dev                      # app at http://localhost:3000
```

## Project structure

```
frontend/
  app/            pages, layout, global styles
  components/     MovieBrowser (search, filter, detail dialog, My List)
  lib/            movie types, sample data, API client
backend/
  app/Models/             Movie model
  app/Http/Controllers/   API MovieController
  routes/api.php          /api/movies routes
  database/migrations/    movies table
  database/seeders/       sample movies
  config/cors.php         allows the frontend to call the API
```

## Next ideas
- Add user accounts and save My List in the database
- Add an admin page to add/edit movies
- Connect a real movie data source instead of seeded data
