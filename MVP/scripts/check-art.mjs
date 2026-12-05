// Checks every public/art/*.svg against the art contract. Usage: node scripts/check-art.mjs [ids...]
import { readFileSync, readdirSync } from 'node:fs';
const dir = process.env.ART_DIR || 'public/art';
const ids = process.argv.slice(2);
const files = ids.length ? ids.map(i => i + '.svg') : readdirSync(dir).filter(f => f.endsWith('.svg'));
let bad = 0;
for (const f of files) {
  const errs = [];
  let s = '';
  try { s = readFileSync(dir + '/' + f, 'utf8'); } catch { errs.push('missing'); }
  if (s) {
    if (!/^<svg[^>]*xmlns="http:\/\/www.w3.org\/2000\/svg"/.test(s.trim())) errs.push('must start with <svg xmlns=...>');
    if (!/viewBox="0 0 (400 400|800 500)"/.test(s)) errs.push('viewBox must be "0 0 400 400" or "0 0 800 500"');
    const ink = s.match(/<g class="ink"[^>]*>([\s\S]*?)<\/g>/);
    if (!ink) errs.push('no <g class="ink">');
    else {
      const paths = ink[1].match(/<path\b/g) || [];
      if (paths.length < 6) errs.push('ink has ' + paths.length + ' paths (min 6)');
      if (paths.length > 60) errs.push('ink has ' + paths.length + ' paths (max 60)');
      const other = ink[1].match(/<(?!path\b|\/)[a-z]+/g);
      if (other) errs.push('ink may only contain <path>: found ' + [...new Set(other)].join(','));
      if (/fill="(?!none)/.test(ink[1])) errs.push('ink paths must not be filled');
    }
    if (!/<g class="wash"/.test(s)) errs.push('no <g class="wash">');
    if (/<text\b|<image\b|<script\b|<style\b/.test(s)) errs.push('no text/image/script/style allowed');
    if (s.indexOf('class="wash"') > s.indexOf('class="ink"')) errs.push('wash group must come before ink group');
  }
  if (errs.length) { bad++; console.log('FAIL', f, '-', errs.join('; ')); } else console.log('ok  ', f);
}
process.exit(bad ? 1 : 0);
