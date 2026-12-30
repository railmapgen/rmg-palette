import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { getRGBByPantone, normalisePantoneCode } from './pantone-service';

describe('normalisePantoneCode', () => {
    it.each([
        ['130 C', '130 C'],
        [' 130  c ', '130 C'],
        ['355-C', '355 C'],
        ['130C', '130 C'],
        ['7405u', '7405 U'],
        ['purple-c', 'PURPLE C'],
        ['pantone 130 c', '130 C'],
        ['PANTONE® 130 C', '130 C'],
        ['13-0647', '13-0647 TCX'],
        ['13-0647 tcx', '13-0647 TCX'],
        ['13 0647 TCX', '13-0647 TCX'],
        ['Cool Gray 9 C', 'COOL GRAY 9 C'],
        ['cool-gray-9-c', 'COOL GRAY 9 C'],
        ['Process Blue C', 'PROCESS BLUE C'],
        ['process-blue-c', 'PROCESS BLUE C'],
    ])('normalises %s to %s', (input, expected) => {
        expect(normalisePantoneCode(input)).toBe(expected);
    });
});

describe('getRGBByPantone', () => {
    it('resolves coated, uncoated and TCX codes from the local dataset', async () => {
        await expect(getRGBByPantone('130 C')).resolves.toBe('#F2A900');
        await expect(getRGBByPantone('7405 U')).resolves.toBe('#E6B10E');
        await expect(getRGBByPantone('11-0103 TCX')).resolves.toBe('#F3ECE0');
        // Official names use spaces, not the dataset's dashes.
        await expect(getRGBByPantone('Cool Gray 9 C')).resolves.toBe('#75787B');
        await expect(getRGBByPantone('Process Blue C')).resolves.toBe('#0085CA');
    });

    it('prefers the official conversion already used by existing palettes', async () => {
        // Guangzhou palette was generated from official data; the community
        // dataset has #7D9BC1 / #201747 for these codes.
        await expect(getRGBByPantone('652 C')).resolves.toBe('#7D9CC0');
        await expect(getRGBByPantone('275 C')).resolves.toBe('#211747');
        // Singapore stores this as 355-C with the official hex.
        await expect(getRGBByPantone('355-c')).resolves.toBe('#009739');
    });

    it('resolves codes seeded from existing palettes that the dataset does not carry', async () => {
        await expect(getRGBByPantone('Process Magenta C')).resolves.toBe('#D60078');
        await expect(getRGBByPantone('2101 C')).resolves.toBe('#8A75D1');
        await expect(getRGBByPantone('13-0647')).resolves.toBe('#F5DF4D');
    });

    it('resolves every Pantone code in existing palettes to the stored colour', async () => {
        const palettesDir = path.join(process.cwd(), 'public/resources/palettes');
        let checked = 0;
        for (const file of readdirSync(palettesDir).filter(f => f.endsWith('.json'))) {
            const lines = JSON.parse(readFileSync(path.join(palettesDir, file), 'utf8')) as {
                colour: string;
                pantone?: string;
            }[];
            for (const line of lines) {
                if (!line.pantone) continue;
                await expect(getRGBByPantone(line.pantone)).resolves.toBe(line.colour.toUpperCase());
                checked++;
            }
        }
        expect(checked).toBeGreaterThan(0);
    });

    it('rejects unknown codes and aborted lookups', async () => {
        await expect(getRGBByPantone('0000 C')).rejects.toThrow('Unable to find Pantone colour');
        const controller = new AbortController();
        controller.abort();
        await expect(getRGBByPantone('130 C', controller.signal)).rejects.toThrow('aborted');
    });
});
