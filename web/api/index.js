// The API, bundled from server/vercel.ts by `npm run build`.
// It is plain JavaScript on purpose: Vercel's own TypeScript step cannot read this
// project's TypeScript version, so the bundling happens in our build instead.
export { default } from '../server-dist/vercel.js'
