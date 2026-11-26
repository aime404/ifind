import { execSync } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const venvWin = path.resolve(__dirname, '../../backend/.venv/Scripts/python.exe');
const venvUnix = path.resolve(__dirname, '../../backend/.venv/bin/python');
const script = path.resolve(__dirname, '../../backend/scripts/export_openapi.py');

const py = existsSync(venvWin) ? venvWin : existsSync(venvUnix) ? venvUnix : 'python';
execSync(`"${py}" "${script}"`, { stdio: 'inherit' });
