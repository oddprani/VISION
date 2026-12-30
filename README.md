# VISION 1.2 for ChatGPT and Claude

## Use ChatGPT with your existing account

1. Open VISION.html in Chrome, choose a project, and click the glowing orb. Or use the command field on Home.
2. Select ChatGPT. Try "Add a title saying First impressions for two seconds, then put a marker at 3 seconds."
3. Review the text, click Copy prompt, paste into ChatGPT and send. It includes timeline details and filenames. Video and audio stay in the browser.
4. Copy the JSON reply into the dialog, choose Preview edits, then Accept or Reject. Use Ctrl+Z to undo an accepted plan. You can also paste a complete JSON plan straight into the assistant.
5. For a storyboard, open Generate, choose ChatGPT as the model, describe the video and choose Generate storyboard. Review the result and send it to the timeline. For a script, open Auto edit, add footage, and choose Draft script with ChatGPT in the Automation step.

Auto still tries built-in commands first. In a supported Claude host it can ask Claude for other edits. The ChatGPT mode uses a manual handoff unless the optional local server is configured. A compatible ChatGPT widget host may also expose a send-to-chat button. A standalone HTML file cannot read your ChatGPT login or automatically retrieve chat replies.

## Direct OpenAI requests (optional)

The packaged local server works with Node 20 or later. Set OPENAI_API_KEY in your private server environment. Never paste a key into VISION, a prompt or source code. Set OPENAI_MODEL if your account needs a different Responses API text model. The default is gpt-4.1-mini.

Run node server.cjs from this folder. Open http://127.0.0.1:4179 in Chrome and select ChatGPT. Review the prompt and click Send via OpenAI API. API usage is billed separately. Only the local server reads the key. Keep it bound to loopback. Stop the server with Ctrl+C when done. The supplied dist folder is ready to run. No npm install is required unless you are rebuilding the project.

The API adapter was tested with simulated service responses. No API credentials are bundled. Claude host permissions and live paid API calls were not tested. The ChatGPT tests exercise plan validation, accept/reject/undo, storyboards and script import. A separate hosted ChatGPT app is not needed for these local workflows.

## Start editing

Open VISION.html directly in desktop Chrome. The editor, project examples and render engine are inside this file. No install or API key is needed for the included examples.

- Choose **The second call** on Home to open the new MASAL AI cut. **Masal AI ad** still opens the original.
- Choose **New Project** for your footage. Use **Import media**, then click a thumbnail to insert it at the playhead. Use its play icon to preview it separately.
- Drag a clip's edges to trim. Press Space to play, S to split and Ctrl+Z or Ctrl+Shift+Z to undo or redo. Click a title and change Text content in Properties.
- For automatic editing, choose **Auto edit** and add footage. Choose **Use sample footage** to run the included walkthrough with a matching script. Supply a script for your own captions.
- Use **Export** and **Start export**. When the job finishes, click the download arrow in the queue.

## Keeping projects

Ctrl+S saves to the browser's IndexedDB. Use the same browser profile and location. Local files, localhost and hosted sites may have separate storage. Keep the raw media and download a project JSON backup before moving the editor or clearing browser data.

A JSON backup carries edit decisions and media references. Import the original media first when moving projects. Matching filenames, media kinds, byte counts and durations help reconnect the references. For missing clips, select a clip and choose Replace media. All cuts from that missing source are relinked together. The two bundled ads use the Home buttons to load their sources.

## Development

Open this folder in VS Code. Use Node 20 or later. The prebuilt editor works independently of npm. To rebuild, run npm install and npm run build. The build produces VISION.html and dist/. Run npm start to serve dist/ on http://127.0.0.1:4179. An optional Windows launcher is included. The launcher needs Node. The offline HTML is the tested route.

The build uses React 18, esbuild, Tailwind, Lucide, Mediabunny, gifenc and a store-only PNG archive writer. Fontsource packages are optional. The supplied offline build uses local fonts and system fallbacks, which can change line wrapping between machines. Recheck titles before sending an export.

## Deploy to Vercel

`vercel.json` builds the static editor into `dist/`. Run `vercel --prod` from the project folder to deploy it. Direct OpenAI requests through `server.cjs` are a local-server feature and are not included in the static Vercel deployment.

## Regression checks

With desktop Chrome installed, run npm install --no-save playwright and npm test. Tests launch isolated Chrome profiles against the standalone build. Output samples go into test-results/. They exercise the supplied project, library panels, automatic edit, file import, duplicate after redo, overlapping audio, assistant decisions, playback, stepping, persistence, export cancellation, short MP4, WebM, GIF and PNG renders and missing media handling.

The full review cut ran through the editor's timeline and MP4 download queue at 1080 × 1920, 30 fps. It has 585 frames and AAC audio. The walkthrough generated a 20-clip timeline using its supplied script.

## Scope

Built-in commands run locally. Claude service requests, Whisper transcription, external video generation, Adobe automation and ProRes require separate integrations. Browser codec support varies. Prefer the frame-accurate export method in Chrome. Keep the tab visible during real-time recording. This pass focused on desktop editing. Long batches, mobile, 4K and third-party integrations have not been exhaustively tested.

See THIRD-PARTY.txt for runtime dependency notices.
