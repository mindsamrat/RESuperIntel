// Adds a base64 copy of the map to dist/ for hosts that will not serve .gz files.
import { readFileSync, writeFileSync } from 'node:fs';
writeFileSync('dist/city.json', JSON.stringify(readFileSync('dist/city.bin.gz').toString('base64')));
