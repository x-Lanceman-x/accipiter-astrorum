// Packs the whole game into one HTML file that opens with a double-click: no server, no Node.js.
// Run `npm run release`; the file goes to dist/, ready to attach to a GitHub release.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const game = new URL('../', import.meta.url), dist = new URL('../../dist/', import.meta.url);
const read = name => readFileSync(new URL(name, game), 'utf8');

const script = execSync('npx --yes esbuild@0.28.2 js/main.js --bundle --format=esm --charset=utf8', { cwd: game, encoding: 'utf8', maxBuffer: 1e8 })
  .replaceAll('</script', '<\\/script'); // would end the inline script early

// Swaps one tag for its contents, and stops if index.html no longer has that tag.
const swap = (html, tag, text) => {
  if (!html.includes(tag)) throw new Error('index.html has no ' + tag);
  return html.replace(tag, () => text);
};
let html = read('index.html');
html = swap(html, '<link rel="stylesheet" href="style.css">', '<style>\n' + read('style.css') + '</style>');
html = swap(html, '<script type="module" src="js/main.js"></script>', '<script type="module">\n' + script + '</script>');

mkdirSync(dist, { recursive: true });
writeFileSync(new URL('Accipiter-Astrorum.html', dist), html);
console.log('dist/Accipiter-Astrorum.html', Math.round(html.length / 1024) + ' KB');
