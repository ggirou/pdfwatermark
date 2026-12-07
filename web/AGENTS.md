# Repository Guidelines

## Project Structure

This repository is a blank starting point for a static website. Keep browser code in plain HTML, CSS, and JavaScript. A simple layout is `index.html` at the root, styles in `css/`, scripts in `js/`, and images or other static files in `assets/`. Add folders only when they help organize real project files. Do not introduce a server framework, bundler, or build step unless the project requirements change.

## Development and Preview

There is currently no build or test command. Open `index.html` directly in a browser to preview basic pages. If browser restrictions require a local server, use an available static file server and serve the repository root; the site should not depend on server-side processing.

## Code Style

Use semantic HTML elements and accessible labels, headings, and alternative text. Use two spaces for indentation in HTML, CSS, and JavaScript. Keep CSS in `.css` files and JavaScript in `.js` files, and load scripts with `defer` when they do not need to run during parsing. Use lowercase, hyphen-separated names for files (for example, `contact-form.js`). Prefer descriptive `camelCase` names for JavaScript variables and functions. Avoid inline styles and scripts so assets remain easy to maintain.

## Testing and Validation

No testing framework or coverage requirement is configured. For each change, open the affected page in a browser and check its layout and interactions at desktop and narrow mobile widths. Check the browser console for errors, verify links and form behavior, and ensure images have useful alternative text. If automated checks are added later, document their commands here.

## Commits and Pull Requests

No commit convention is established yet. Write short, imperative commit subjects that describe one change, such as `Add responsive landing page`. Pull requests should summarize the visible changes, include steps to preview them, and attach screenshots for visual changes. Link a related issue when one exists.

## Configuration and Dependencies

Keep the site deployable as static files. Do not commit credentials, private configuration, generated output, or unnecessary dependencies. If an external library becomes necessary, explain why and keep its use limited to the required functionality.
