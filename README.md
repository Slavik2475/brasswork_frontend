# Brasswork Makerspace — frontend

The review page staff use to read a drafted application review and record their
own decision. Plain HTML, CSS and JavaScript: no build step, no dependencies, no
framework.

**The model drafts. A person decides.** The page always shows the draft as a
draft, and the decision form is a separate panel that writes to the backend.

The API and the pipeline live in the separate `brasswork_backend` repository.

```
frontend/
  index.html    the page
  app.js        list, detail, decision form, history
  style.css     styling
  config.js     where the API lives
  serve.py      a static server, nothing else
```

## Run it

Start the backend first (`cd backend && python -m api.server`), then:

```bash
python frontend/serve.py                 # http://127.0.0.1:5500
python frontend/serve.py --port 8080
```

Opening `index.html` straight from disk mostly works, but `file://` pages have a
null origin and are blocked by CORS, so use `serve.py`.

## Pointing at the API

`frontend/config.js` holds the default:

```js
window.BRASSWORK_API = "http://127.0.0.1:8000";
```

Change that, or override per visit with `?api=http://127.0.0.1:9000`. If the API
is not running, the page says so instead of showing an empty list.

The backend must allow the page's origin — it allows `127.0.0.1:5500` and
`localhost:5500` out of the box; add more with
`python -m api.server --allow-origin http://127.0.0.1:8080`.

## What it does

- Search and filter the list by review flag, decision, area, or a failed or
  unclear rule check.
- Detail view: the application as submitted, the rule checks with their
  details, the draft marked **Draft — not a decision**, then a separate **Staff
  decision** panel.
- Decisions: book induction / ask for more info / decline (reason required to
  decline), with the full history shown underneath.
- **Export decisions.csv** downloads the decisions recorded in the backend.

The draft is read-only here. Nothing on this page is stored in the browser.

## Deploy on Render

Static Site from this repository (`render.yaml` is included):

| Setting | Value |
| --- | --- |
| Type | Static Site |
| Root Directory | `frontend` |
| Build Command | `bash build.sh` |
| Publish Directory | `.` |

`build.sh` writes `config.js` from one environment variable:

| Key | Example value |
| --- | --- |
| `API_BASE` | `https://brasswork-api.onrender.com` |

Set that to the backend service's URL, and add this site's origin to the
backend's `ALLOWED_ORIGINS`. Without it the page builds with the local default
and cannot reach the API.

## API calls used

`GET /api/summary`, `GET /api/applications`, `GET /api/applications/{id}`,
`POST /api/decisions`, `GET /export/decisions.csv`.
