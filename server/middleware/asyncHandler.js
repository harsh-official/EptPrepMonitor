// Express 4 does not catch rejections from async handlers: the request hangs
// forever and Node's default unhandled-rejection policy takes the process down.
// A bad id in a query string was enough to trigger it, so every async handler
// goes through here and rejections reach the error middleware in app.js.
export const ah = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

// Mongo treats a plain string as a regex, so metacharacters in user input
// either break the query (an unbalanced paren throws) or turn into a pattern
// the user did not intend. Escape before handing it to $regex.
export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
