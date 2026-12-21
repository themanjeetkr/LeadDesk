# LeadDesk — Simple Code Guide

This guide explains the project using a few simple ideas. The code is already split by purpose, so you usually need to change only one area at a time.

## What happens when someone submits the form

1. The React page collects the form values.
2. The browser checks the values using `shared/validation.js`.
3. The browser sends `POST /api/leads` to the Express server.
4. The server checks the values again.
5. The server saves or updates a lead in MongoDB.
6. The browser shows a success or error message.

## Main folders

- `client/src/pages/` — full-screen React pages.
- `client/src/components/` — small reusable pieces of the interface.
- `server/src/routes/` — URL endpoints such as `/api/leads` and `/api/admin/login`.
- `server/src/services/` — database and external-service work.
- `server/src/middleware/` — checks run before protected routes.
- `shared/validation.js` — rules used by both the browser and server.
- `server/tests/` — automatic checks for expected behavior.

## Start here if you are learning

1. Open `client/src/App.jsx` to see the website pages.
2. Open `client/src/pages/EnquiryPage.jsx` to follow the public form.
3. Open `server/src/routes/leads.js` to see what happens after the form is submitted.
4. Open `server/src/services/leads.js` to see MongoDB save and update code.
5. Open `server/src/app.js` only when you want to understand server setup.

## Rules for making changes

- Change text and form fields in the page files.
- Change data rules in `shared/validation.js`.
- Change API behavior in `server/src/routes/`.
- Change MongoDB queries in `server/src/services/`.
- Add a test before changing important behavior.

## Quick commands

```text
npm run dev     Start the website and server
npm test        Run automatic tests
npm run lint    Check code for common mistakes
npm run build   Build the website for production
```

## A simple request example

```text
EnquiryPage.jsx
  -> api.js
  -> leads route
  -> leads service
  -> MongoDB
```

The browser does not talk to MongoDB directly. It sends an API request to Express, and Express saves or reads the data.
