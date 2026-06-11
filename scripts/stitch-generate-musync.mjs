import { stitch } from '@google/stitch-sdk';
import { writeFileSync } from 'fs';

const STITCH_API_KEY = process.env.STITCH_API_KEY || "";
if (STITCH_API_KEY) {
  process.env.STITCH_API_KEY = STITCH_API_KEY;
}

const PROJECT_ID = '1690119060883562944';

async function generatePage(name, filename, prompt) {
  console.log(`\n=== Generating ${name} (${filename}) ===`);
  const project = stitch.project(PROJECT_ID);
  
  // Generate screen
  const screen = await project.generate(prompt, 'DESKTOP', 'GEMINI_3_1_PRO');
  const htmlUrl = await screen.getHtml();
  const imgUrl = await screen.getImage();
  
  console.log(`Screen ID: ${screen.screenId}`);
  console.log(`HTML URL: ${htmlUrl}`);
  console.log(`Image URL: ${imgUrl}`);

  // Download and save HTML
  const resp = await fetch(htmlUrl);
  const html = await resp.text();
  const filePath = `docs/stitch-designs/${filename}`;
  writeFileSync(filePath, html);
  console.log(`Saved to ${filePath} (${html.length} bytes)`);
  return { screenId: screen.screenId, htmlUrl, imgUrl };
}

const pages = [
  {
    name: 'SaaS Landing Page',
    filename: 'saas-landing.html',
    prompt: `MuSync SaaS Landing Page - FULL PAGE desktop design. Dark theme. Pure black #000 background, white text and thin 1px #222 borders. Top nav: MuSync Logo, Features, Comparison, 'Get Started' button. Hero section: 'Mirror your music. Unlimited and Free.' with a floating abstract waveform graphic that animates and scales on scroll. COMPARISON TABLE: MuSync (100% Free, Unlimited Tracks, Private Spotify API Key) vs TuneMyMusic ($4.50/mo, limits on free tier, centralized data) vs Soundiiz ($4.50/mo, limits, centralized). Pitch: 'By bringing your own Spotify API credentials, you bypass SaaS markups. No subscriptions. No limits.' Feature grid with scroll-triggered fade-in transitions. Footer with GitHub links.`
  },
  {
    name: 'SaaS Dashboard',
    filename: 'saas-dashboard.html',
    prompt: `MuSync SaaS App Dashboard - FULL PAGE desktop design. Dark theme. Black background, white outlines. Left sidebar: Logo, Dashboard (active), Sync, Scheduler, Mismatch Review, Connections, Help. Main area: Large glowing glassmorphic Active Sync Panel at the top. It features a prominent album art display (e.g. large square showing beautiful album art with subtle shadow glow), a circular progress bar (78%), track title, artist, playlist name. Stats grid: Total Syncs (145), Success Rate (99.2%), Pending Mismatches. Sync History table showing album art thumbnails next to every track row, target platform icon, and timestamps. Minimalist typography (Inter, JetBrains Mono).`
  },
  {
    name: 'Self-Hosted Dashboard',
    filename: 'selfhosted-dashboard.html',
    prompt: `MuSync Self-Hosted App Dashboard - FULL PAGE desktop design. Dark theme, black background, green accents. Directly opens to dashboard. Left sidebar nav: Logo, Dashboard (active), Sync, Scheduler, Mismatch Review, Settings. Header: 'Self-Hosted Instance' with green pulsing status dot. Main area: Active sync track panel with prominent glowing album art and linear progress bar. Stats card: unlimited local sync count. Host system resources visual panel: CPU load, RAM utilization, active worker count, database size. Sync History list with album art thumbnails and platform path icons.`
  }
];

async function run() {
  for (const page of pages) {
    try {
      await generatePage(page.name, page.filename, page.prompt);
    } catch (err) {
      console.error(`Failed to generate ${page.name}:`, err.message);
    }
  }
}

run();
