import { collectOption } from '../../utils/cli-options';

describe('collectOption', () => {
  it('starts a list from the first value', () => {
    expect(collectOption('typescript', [])).toEqual(['typescript']);
  });

  it('adds a repeated value after the earlier ones', () => {
    expect(collectOption('python', ['typescript'])).toEqual(['typescript', 'python']);
  });

  it('keeps a comma-separated value as given', () => {
    expect(collectOption('typescript,python', [])).toEqual(['typescript,python']);
  });

  it('does not change the list it was given', () => {
    const previous = ['typescript'];

    collectOption('python', previous);

    expect(previous).toEqual(['typescript']);
  });
});
