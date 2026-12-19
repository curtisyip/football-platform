// The Vercel function: the API's own compiled build (pnpm build), not a second compile
// of src/ (decision 0002). vercel.json routes /api, /t, /static and /spike here.
export { default } from "../dist/serverless.js";
