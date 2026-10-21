// Server-only helper for running the Python scripts in scripts/.
//
// Uses `execFile` (no shell), so every argument reaches Python exactly as
// given — user-supplied values can never be interpreted as shell syntax, and
// quoting behaves the same on Windows, macOS and Linux.
//
// Interpreter: `PYTHON_BIN` if set (e.g. a virtualenv's python), otherwise
// `python` on Windows and `python3` everywhere else.
import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export const pythonCmd =
  process.env.PYTHON_BIN || (process.platform === 'win32' ? 'python' : 'python3');

export function runPython(
  scriptPath: string,
  args: Array<string | number>,
  options: { timeout?: number; maxBuffer?: number } = {}
) {
  return execFileAsync(pythonCmd, [scriptPath, ...args.map(String)], options);
}
