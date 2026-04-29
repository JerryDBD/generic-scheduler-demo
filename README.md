# Generic Scheduler Demo

A sanitized Electron desktop demo for step-by-step staff scheduling.

This public copy removes:

- real person names
- unit / department names
- app branding tied to the original workplace

## Features

- date-range scheduling
- manual locking before auto-fill
- step-by-step generation workflow
- conflict and gap review
- CSV export
- editable rules, targets, and special holiday quotas

## Project Structure

- `scheduler-demo.html`: main UI entry
- `renderer.js`: client-side scheduling logic and state handling
- `scheduler-engine.js`: extracted planning engine for holiday special slots
- `styles.css`: app styles
- `electron/main.js`: Electron main process
- `electron/preload.js`: safe desktop bridge

## Run Locally

```bash
npm install
npm start
```

## Package

```bash
npm run pack
npm run dist
```

## Notes

- This repository is a public demo copy, not the original production configuration.
- Some scheduling defaults are intentionally generic after sanitization.
