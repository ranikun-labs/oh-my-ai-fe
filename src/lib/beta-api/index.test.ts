import { betaApi } from '@/lib/beta-api';

describe('beta api connection point', () => {
  it('makes no network call while the flag is OFF and the origin is null', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    await betaApi.submitApply({
      email: 'a@b.c',
      name: 'n',
      introduction: '',
      consent: true,
      ageConfirmed: true,
    });
    await betaApi.acceptInvite('tok');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
