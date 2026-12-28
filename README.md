# Stack Blitz

An original browser-based arcade block game. The first milestone is a playable web version; Android packaging can be added after the game is working well.

## Run locally

This project uses Vite.

1. Install Node.js (or use the GitHub Actions build).
2. Run `npm install`.
3. Run `npm run dev`.
4. Open the local address printed by Vite.

## Project map

- `index.html`: the page structure and the text shown in the interface.
- `src/style.css`: all visual styling. This is the main place to redesign the game.
- `src/game.js`: game rules and board logic. It does not know anything about HTML or CSS.
- `src/main.js`: connects the game engine to the buttons and screen.
- `vite.config.js`: build settings, including the GitHub Pages path.
- `.github/workflows/pages.yml`: builds and publishes the site to GitHub Pages.

## Beginner editing guide

Start with `src/style.css`. The first section contains the main colors, spacing and sizing variables. Search for comments beginning with `EDIT:` to find safe visual customization points.

In `index.html`, edit headings and labels to change interface text. Keep element IDs intact because `src/main.js` uses them to find buttons and display areas.

Avoid changing `src/game.js` while redesigning the interface. It contains the actual game rules.

## Game controls

- Keyboard: Left/Right arrows or A/D to move, Up or W to rotate, Down or S to soft-drop, Space to hard-drop, P/Escape to pause.
- Touch: use the on-screen buttons, or swipe on the board (left/right to move, up to rotate, down to drop).

## Current gameplay

- 10 × 20 playfield
- Seven classic block shapes
- Move, rotate, soft drop and hard drop
- Line clearing and score
- Two-minute round timer
- Pause, game-over and results screens

This is an original project. It is inspired by the broad falling-block arcade genre, not a copy of another game's source code, branding, artwork or audio.
