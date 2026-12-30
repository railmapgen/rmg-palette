#!/usr/bin/env node
/**
 * Generates src/service/pantone-data.json, the local Pantone code -> hex map
 * used by the client-side Pantone lookup (see issue #2547). The previous
 * lookup called Pantone's licensed GraphQL API with an embedded client key,
 * which expired; there is no free official front-end endpoint.
 *
 * Sources (community datasets, values are approximate digital references):
 * - Solid Coated / Uncoated: Pantoner (MIT) https://github.com/jpederson/Pantoner
 * - TCX: pedroduke/pantone-tcx (ISC) https://github.com/pedroduke/pantone-tcx
 *
 * Pantone-to-hex conversion is not unique, so pairs already stored in
 * public/resources/palettes/ (converted with the official Pantone data,
 * e.g. the Guangzhou palette) override the community values and seed codes
 * the datasets do not carry.
 *
 * Run manually when refreshing the dataset: node scripts/generate-pantone-data.mjs
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const SOURCES = {
    coated: 'https://cdn.jsdelivr.net/npm/pantoner@1.1.2/json/pantone-coated.json',
    uncoated: 'https://cdn.jsdelivr.net/npm/pantoner@1.1.2/json/pantone-uncoated.json',
    // Pinned to a commit so regeneration is reproducible.
    tcx: 'https://raw.githubusercontent.com/pedroduke/pantone-tcx/566d68d90f35047a6a1dfca28786b149269184e1/src/pantoneColors.js',
};

// Keep in sync with normalisePantoneCode in src/service/pantone-service.ts.
const normalisePantoneCode = code =>
    code
        .trim()
        .toUpperCase()
        .replace(/®/g, '')
        .replace(/\s+/g, ' ')
        .replace(/^PANTONE /, '')
        // Dashes become spaces, matching official names (Cool Gray 9 C,
        // Process Blue C); TCX codes then get their dash back (13-0647 TCX).
        .replace(/-/g, ' ')
        .replace(/\s+/g, ' ')
        .replace(/^(\d{2}) (\d{4})( ?TCX)?$/, '$1-$2 TCX')
        .replace(/(\d)([CU])$/, '$1 $2');

const fetchText = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch ${url}: ${response.status}`);
    return response.text();
};

const data = new Map();
const add = (code, hex, source) => {
    const normalised = normalisePantoneCode(code);
    const value = hex.replace(/^#/, '').toUpperCase();
    if (!/^[0-9A-F]{6}$/.test(value)) throw new Error(`Invalid hex ${hex} for ${code} from ${source}`);
    const existing = data.get(normalised);
    if (existing && existing !== value) {
        throw new Error(`Conflicting hex for ${normalised}: ${existing} vs ${value} from ${source}`);
    }
    data.set(normalised, value);
};

for (const finish of ['coated', 'uncoated']) {
    const entries = JSON.parse(await fetchText(SOURCES[finish]));
    if (entries.length < 1000) throw new Error(`Suspiciously few ${finish} entries: ${entries.length}`);
    for (const { pantone, hex } of entries) add(pantone, hex, `pantoner ${finish}`);
    console.log(`pantoner ${finish}: ${entries.length} entries`);
}

const tcxSource = await fetchText(SOURCES.tcx);
const tcxEntries = [...tcxSource.matchAll(/name:\s*"[^"]+",\s*hex:\s*"(#[0-9A-Fa-f]{6})",\s*tcx:\s*"([^"]+)"/g)];
if (tcxEntries.length < 2000) throw new Error(`Suspiciously few TCX entries: ${tcxEntries.length}`);
for (const [, hex, code] of tcxEntries) add(`${code} TCX`, hex, 'pantone-tcx');
console.log(`pantone-tcx: ${tcxEntries.length} entries`);

// Official conversions already in the palettes win over community values.
const palettesDir = path.join(root, 'public/resources/palettes');
let overridden = 0;
let seeded = 0;
const official = new Map();
for (const file of (await readdir(palettesDir)).filter(f => f.endsWith('.json')).sort()) {
    const lines = JSON.parse(await readFile(path.join(palettesDir, file), 'utf8'));
    for (const line of lines) {
        if (!line.pantone) continue;
        const code = normalisePantoneCode(line.pantone);
        const value = line.colour.replace(/^#/, '').toUpperCase();
        const existing = official.get(code);
        if (existing && existing !== value) {
            throw new Error(`Conflicting official hex for ${code}: ${existing} vs ${value} in ${file}`);
        }
        official.set(code, value);
    }
}
for (const [code, value] of official) {
    if (!data.has(code)) seeded++;
    else if (data.get(code) !== value) overridden++;
    data.set(code, value);
}
console.log(`official palette pairs: ${official.size} (${overridden} overriding dataset, ${seeded} seeding missing codes)`);

const sorted = [...data.entries()].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }));
const body = sorted.map(([code, hex]) => `    ${JSON.stringify(code)}: ${JSON.stringify(hex)}`).join(',\n');
await writeFile(path.join(root, 'src/service/pantone-data.json'), `{\n${body}\n}\n`);
console.log(`wrote src/service/pantone-data.json with ${sorted.length} entries`);
