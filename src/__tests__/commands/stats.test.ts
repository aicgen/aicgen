// chalk is ESM-only; a chainable pass-through keeps the output plain (chalk.blue.bold(text) -> text).
jest.mock('chalk', () => {
  const plain = (): unknown => new Proxy((text: string) => text, { get: () => plain() });
  return { __esModule: true, default: plain() };
});

import { statsCommand } from '../../commands/stats';

// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

async function runStats(): Promise<string[]> {
  const lines: string[] = [];
  const spy = jest.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.map(String).join(' ').replace(ANSI_PATTERN, ''));
  });
  try {
    await statsCommand();
  } finally {
    spy.mockRestore();
  }
  return lines;
}

describe('statsCommand', () => {
  it('lists the SDLC workflows under their namespaced /acg-* names', async () => {
    const lines = await runStats();

    const commands = lines
      .filter(line => /^\s+\/\S+/.test(line))
      .map(line => line.trim().split(/\s+/)[0]);

    expect(commands).toEqual([
      '/acg-spec',
      '/acg-research',
      '/acg-plan',
      '/acg-build',
      '/acg-check',
      '/acg-ship',
    ]);
  });

  it('shows how many guidelines apply to each datasource', async () => {
    const lines = await runStats();

    const start = lines.findIndex(line => line.includes('By Datasource'));
    const rows = lines.slice(start + 1).filter(line => /^\s+\S+\s+\d+$/.test(line));

    expect(start).toBeGreaterThan(-1);
    expect(rows.map(row => row.trim().split(/\s+/)[0])).toEqual(expect.arrayContaining(['sql', 'nosql']));
  });
});
